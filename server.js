import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { randomUUID } from "node:crypto";

loadDotEnv();

const PORT = Number(process.env.PORT || 3000);
const ROOT = join(process.cwd(), "public");
const RUN_ROOT = join(process.cwd(), ".family-ties-runs");

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8"
};

function loadDotEnv() {
  const envPath = join(process.cwd(), ".env");
  if (!existsSync(envPath)) return;

  const lines = readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const equals = trimmed.indexOf("=");
    if (equals === -1) continue;

    const key = trimmed.slice(0, equals).trim();
    let value = trimmed.slice(equals + 1).trim();
    if (!key || process.env[key]) continue;

    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

const PACKET_DIR = join(process.cwd(), "data", "source-packets");
const packetManifest = JSON.parse(readFileSync(join(PACKET_DIR, "manifest.json"), "utf8"));

function loadSourcePacket(fileName) {
  return JSON.parse(readFileSync(join(PACKET_DIR, fileName), "utf8"));
}

function getDemoFamily(packetId) {
  const packet = packetManifest.find((item) => item.id === packetId) || packetManifest[0];
  return {
    ...packet,
    sourcePacket: loadSourcePacket(packet.sourcePacketFile)
  };
}

function slug(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "source";
}

function sanitizeCustomPacket(packet) {
  if (!packet || typeof packet !== "object") return null;
  const title = String(packet.title || "Custom Source Packet").trim().slice(0, 120);
  const sources = Array.isArray(packet.sources) ? packet.sources.slice(0, 8).map((source, index) => ({
    id: `S-CUSTOM-${String(index + 1).padStart(2, "0")}-${slug(source?.title || `source-${index + 1}`).toUpperCase()}`,
    title: String(source?.title || `Custom Source ${index + 1}`).trim().slice(0, 140),
    type: String(source?.type || "other").trim().slice(0, 40),
    date: String(source?.date || "").trim().slice(0, 40),
    url: String(source?.url || "").trim().slice(0, 240),
    text: String(source?.text || "").trim().slice(0, 2200)
  })).filter((source) => source.title && source.text) : [];

  if (!sources.length) return null;

  return {
    id: "custom-source-packet",
    label: title,
    shortLabel: "Custom packet",
    description: "User-created demo-safe source packet normalized by the app before the sandbox run.",
    privacy: "User-created packet. Use only public, fictional, or demo-safe records.",
    sourcePacket: {
      title,
      privacy: "User-created packet. Use only public, fictional, or demo-safe records.",
      sources
    }
  };
}

function resolveFamily(options) {
  return sanitizeCustomPacket(options.customPacket) || getDemoFamily(options.packet);
}

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body, null, 2));
}

function parseArtifactJson(content) {
  return JSON.parse(String(content).replace(/^\uFEFF/, ""));
}

async function hasAgentsSdk() {
  try {
    await import("@openai/agents");
    await import("@openai/agents/sandbox");
    return true;
  } catch {
    return false;
  }
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

async function writeRunFile(runDir, relativePath, content) {
  const filePath = join(runDir, relativePath);
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, content, "utf8");
}

async function createFamilyVaultRun(options = {}) {
  const family = resolveFamily(options);
  if (!await hasAgentsSdk()) {
    throw new Error("Install dependencies with npm install before running the SandboxAgent demo.");
  }
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("Set OPENAI_API_KEY before running the SandboxAgent demo.");
  }
  const { runFamilyTiesAgent } = await import("./agents/family-ties-agent.mjs");
  const runId = `run-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`;
  const runDir = join(RUN_ROOT, runId);

  await mkdir(runDir, { recursive: true });
  const agentResult = await runFamilyTiesAgent({
    sourcePacket: family.sourcePacket,
    packetLabel: family.label
  });

  const files = Array.isArray(agentResult.files) ? agentResult.files : [];
  if (!files.length) {
    throw new Error("SandboxAgent returned no artifact files.");
  }

  for (const artifact of files) {
    if (!artifact?.path || typeof artifact.content !== "string") continue;
    await writeRunFile(runDir, artifact.path, artifact.content);
  }

  const graphFile = files.find((artifact) => artifact.path === "output/family-ties-vault/graph.json");
  const graph = graphFile ? parseArtifactJson(graphFile.content) : { nodes: [], edges: [], sources: [] };
  const log = Array.isArray(agentResult.log) ? agentResult.log : ["SandboxAgent completed the run."];
  const reviewQueue = Array.isArray(agentResult.reviewQueue) ? agentResult.reviewQueue : [];
  const stats = agentResult.stats || {
    people: graph.nodes?.length || 0,
    sources: family.sourcePacket.sources.length,
    relationships: graph.edges?.length || 0,
    vaultFiles: files.filter((artifact) => artifact.path.startsWith("output/family-ties-vault/")).length
  };

  return {
    runId,
    runDir,
    packet: {
      id: family.id,
      label: family.label,
      defaultPerson: agentResult.defaultPerson || "",
      custom: family.id === "custom-source-packet"
    },
    manifest: files.find((artifact) => artifact.path === "manifest.json")?.content
      ? parseArtifactJson(files.find((artifact) => artifact.path === "manifest.json").content)
      : { mode: "agents-sdk-sandbox", packetLabel: family.label },
    graph,
    log,
    files: files.map((artifact) => artifact.path),
    reviewQueue,
    stats,
    options: {
      packet: options.packet,
      customPacket: Boolean(options.customPacket)
    }
  };
}

function safeRunPath(runId, relativePath) {
  const normalized = normalize(relativePath).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(RUN_ROOT, runId, normalized);
  if (!filePath.startsWith(join(RUN_ROOT, runId))) return null;
  return filePath;
}

async function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const requested = url.pathname === "/" ? "/index.html" : url.pathname;
  const normalized = normalize(decodeURIComponent(requested)).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(ROOT, normalized);

  try {
    const content = await readFile(filePath);
    res.writeHead(200, {
      "Content-Type": mimeTypes[extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    res.end(content);
  } catch {
    json(res, 404, { error: "Not found" });
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (req.method === "GET" && url.pathname === "/api/status") {
      const agentsSdkInstalled = await hasAgentsSdk();
      json(res, 200, {
        app: "Family Ties",
        mode: "agents-sdk-sandbox",
        hasApiKey: Boolean(process.env.OPENAI_API_KEY),
        hasAgentsSdk: agentsSdkInstalled,
        bestPracticeSource: "https://developers.openai.com/api/docs/guides/agents/sandboxes"
      });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/demo-families") {
      json(res, 200, packetManifest.map((family) => ({
        id: family.id,
        label: family.label,
        shortLabel: family.shortLabel,
        description: family.description,
        privacy: family.privacy,
        sources: loadSourcePacket(family.sourcePacketFile).sources.length
      })));
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/source-packet") {
      json(res, 200, getDemoFamily(url.searchParams.get("packet")).sourcePacket);
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/runs") {
      const body = await readJson(req);
      const result = await createFamilyVaultRun(body);
      json(res, 200, result);
      return;
    }

    const runFileMatch = url.pathname.match(/^\/api\/runs\/([^/]+)\/file$/);
    if (req.method === "GET" && runFileMatch) {
      const filePath = safeRunPath(runFileMatch[1], url.searchParams.get("path") || "");
      if (!filePath || !existsSync(filePath)) {
        json(res, 404, { error: "Run file not found" });
        return;
      }
      const content = await readFile(filePath);
      res.writeHead(200, {
        "Content-Type": mimeTypes[extname(filePath)] || "text/plain; charset=utf-8",
        "Cache-Control": "no-store"
      });
      res.end(content);
      return;
    }

    if (req.method === "GET") {
      await serveStatic(req, res);
      return;
    }

    json(res, 405, { error: "Method not allowed" });
  } catch (error) {
    json(res, 500, { error: error instanceof Error ? error.message : "Unknown error" });
  }
});

server.listen(PORT, () => {
  console.log(`Family Ties running at http://localhost:${PORT}`);
});
