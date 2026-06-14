import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const APP_ROOT = dirname(fileURLToPath(import.meta.url));
loadDotEnv();

const PORT = Number(process.env.PORT || 3000);
const ROOT = join(APP_ROOT, "public");
const RUN_ROOT = join(APP_ROOT, ".family-ties-runs");

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8"
};

function loadDotEnv() {
  const envPath = join(APP_ROOT, ".env");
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

const PACKET_DIR = join(APP_ROOT, "data", "source-packets");

function loadPacketManifest() {
  return JSON.parse(readFileSync(join(PACKET_DIR, "manifest.json"), "utf8"));
}

function loadSourcePacket(fileName) {
  return JSON.parse(readFileSync(join(PACKET_DIR, fileName), "utf8"));
}

function getDemoFamily(packetId) {
  const packetManifest = loadPacketManifest();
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

function escapeSvg(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&apos;"
  }[char]));
}

function wrapSvgText(text, maxChars = 18) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

function renderGraphTreeSvg(graph = {}) {
  const ids = new Set((graph.nodes || []).map((node) => node.id).filter(Boolean));
  const edges = (graph.edges || [])
    .map((edge) => ({
      ...edge,
      from: edge.from || edge.source,
      to: edge.to || edge.target
    }))
    .filter((edge) => edge.from && edge.to);
  for (const edge of edges) {
    ids.add(edge.from);
    ids.add(edge.to);
  }
  if (!ids.size) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 360"><rect width="720" height="360" fill="#fbfcfd"/><text x="360" y="180" text-anchor="middle" font-family="Inter, Segoe UI, sans-serif" font-size="16" fill="#667481">No graph data available</text></svg>`;
  }

  const people = [...ids].sort((a, b) => a.localeCompare(b));
  const parentEdges = edges.filter((edge) => ["parent", "parent-child"].includes(edge.type));
  const childParents = new Map();
  for (const edge of parentEdges) {
    childParents.set(edge.to, [...(childParents.get(edge.to) || []), edge.from]);
  }

  const spousePairs = [];
  const spouseKeys = new Set();
  const addPair = (a, b) => {
    if (!a || !b || a === b) return;
    const pair = [a, b].sort();
    const key = pair.join("::");
    if (!spouseKeys.has(key)) {
      spouseKeys.add(key);
      spousePairs.push(pair);
    }
  };

  for (const edge of edges.filter((item) => item.type === "spouse")) {
    addPair(edge.from, edge.to);
  }
  for (const parents of childParents.values()) {
    const uniqueParents = [...new Set(parents)].sort();
    if (uniqueParents.length === 2) addPair(uniqueParents[0], uniqueParents[1]);
  }

  const generation = Object.fromEntries(people.map((person) => [person, 0]));
  for (let i = 0; i < people.length; i += 1) {
    for (const edge of parentEdges) {
      generation[edge.to] = Math.max(generation[edge.to] || 0, (generation[edge.from] || 0) + 1);
    }
  }
  for (const [a, b] of spousePairs) {
    const shared = Math.max(generation[a] || 0, generation[b] || 0);
    generation[a] = shared;
    generation[b] = shared;
  }

  const usedInUnit = new Set();
  const units = [];
  for (const [a, b] of spousePairs) {
    if (usedInUnit.has(a) || usedInUnit.has(b)) continue;
    usedInUnit.add(a);
    usedInUnit.add(b);
    units.push({ people: [a, b], generation: Math.max(generation[a] || 0, generation[b] || 0) });
  }
  for (const person of people) {
    if (!usedInUnit.has(person)) units.push({ people: [person], generation: generation[person] || 0 });
  }

  const byGeneration = new Map();
  for (const unit of units) {
    byGeneration.set(unit.generation, [...(byGeneration.get(unit.generation) || []), unit]);
  }

  const levels = [...byGeneration.keys()].sort((a, b) => a - b);
  const card = { width: 146, height: 60 };
  const spouseGap = 18;
  const gapX = 54;
  const gapY = 108;
  const pad = 48;
  const unitWidth = (unit) => unit.people.length * card.width + (unit.people.length - 1) * spouseGap;
  const maxRowWidth = Math.max(...levels.map((level) => {
    const row = byGeneration.get(level);
    return row.reduce((sum, unit) => sum + unitWidth(unit), 0) + Math.max(0, row.length - 1) * gapX;
  }));
  const width = Math.max(760, pad * 2 + maxRowWidth);
  const height = Math.max(360, pad * 2 + levels.length * card.height + (levels.length - 1) * gapY);
  const positions = {};

  for (const level of levels) {
    const row = byGeneration.get(level).sort((a, b) => a.people.join(" ").localeCompare(b.people.join(" ")));
    const rowWidth = row.reduce((sum, unit) => sum + unitWidth(unit), 0) + Math.max(0, row.length - 1) * gapX;
    let cursor = (width - rowWidth) / 2;
    const y = pad + levels.indexOf(level) * (card.height + gapY);
    for (const unit of row) {
      unit.people.forEach((person, index) => {
        positions[person] = { x: cursor + index * (card.width + spouseGap), y };
      });
      cursor += unitWidth(unit) + gapX;
    }
  }

  const spouseLines = spousePairs.map(([a, b]) => {
    if (!positions[a] || !positions[b]) return "";
    const from = positions[a].x < positions[b].x ? positions[a] : positions[b];
    const to = from === positions[a] ? positions[b] : positions[a];
    const y = from.y + card.height / 2;
    return `<path d="M ${from.x + card.width} ${y} L ${to.x} ${y}" stroke="#9aa8b3" stroke-width="2" stroke-dasharray="5 4" fill="none"/>`;
  }).join("");

  const childLines = [...childParents.entries()].map(([child, parents]) => {
    const to = positions[child];
    const placedParents = [...new Set(parents)].map((parent) => positions[parent]).filter(Boolean);
    if (!to || !placedParents.length) return "";
    const x1 = placedParents.reduce((sum, parent) => sum + parent.x + card.width / 2, 0) / placedParents.length;
    const y1 = Math.max(...placedParents.map((parent) => parent.y + card.height));
    const x2 = to.x + card.width / 2;
    const y2 = to.y;
    const midY = y1 + Math.max(26, (y2 - y1) / 2);
    return `<path d="M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}" stroke="#6c7a86" stroke-width="2" fill="none"/>`;
  }).join("");

  const cards = people.map((person) => {
    const { x, y } = positions[person];
    const lines = wrapSvgText(person);
    const text = lines.map((line, index) => (
      `<tspan x="${x + card.width / 2}" dy="${index === 0 ? 0 : 15}">${escapeSvg(line)}</tspan>`
    )).join("");
    return `<g><rect x="${x}" y="${y}" width="${card.width}" height="${card.height}" rx="8" fill="#ffffff" stroke="#b9c8d3" stroke-width="1.5"/><circle cx="${x + 18}" cy="${y + 18}" r="5" fill="#1f6f5d"/><text x="${x + card.width / 2}" y="${y + 25}" text-anchor="middle" font-family="Inter, Segoe UI, sans-serif" font-size="12.5" font-weight="700" fill="#14212b">${text}</text></g>`;
  }).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Family tree generated from graph data"><rect width="${width}" height="${height}" fill="#fbfcfd"/>${childLines}${spouseLines}${cards}</svg>`;
}

function upsertArtifact(files, path, content) {
  const existing = files.find((artifact) => artifact.path === path);
  if (existing) {
    existing.content = content;
  } else {
    files.push({ path, content });
  }
}

function listVaultFiles(files, folder) {
  return files
    .map((artifact) => artifact.path)
    .filter((path) => path.startsWith(`output/family-ties-vault/${folder}/`) && path.endsWith(".md"))
    .map((path) => path.replace(`output/family-ties-vault/${folder}/`, "").replace(/\.md$/, ""))
    .sort((a, b) => a.localeCompare(b));
}

function renderVaultIndex({ family, graph, files, reviewQueue }) {
  const people = listVaultFiles(files, "People");
  const sources = listVaultFiles(files, "Sources");
  const places = listVaultFiles(files, "Places");
  const events = listVaultFiles(files, "Events");
  const graphPeople = (graph.nodes || []).map((node) => node.id).filter(Boolean).sort((a, b) => a.localeCompare(b));
  const personList = people.length ? people : graphPeople;
  const linkList = (items, folder) => items.length
    ? items.map((item) => `- [[${folder}/${item}|${item}]]`).join("\n")
    : "- None generated.";

  return `---
type: vault-index
packet: "${family.label}"
generated_by: "Family Ties"
---

# ${family.label} Family Ties Vault

This Obsidian-compatible vault was generated from \`input/source-packet.json\` in a sandboxed agent workspace.

## People

${linkList(personList, "People")}

## Sources

${linkList(sources, "Sources")}

## Places

${linkList(places, "Places")}

## Events

${linkList(events, "Events")}

## Review Queue

${reviewQueue.length ? reviewQueue.map((item) => `- ${item}`).join("\n") : "- No review items reported."}

## Data Files

- [[family-tree]]
- [[research-log]]
- \`graph.json\`
`;
}

function renderFamilyTreeNote({ family, graph }) {
  return `---
type: family-tree
packet: "${family.label}"
---

# ${family.label} Family Tree

The visual SVG is exported at:

\`\`\`text
output/tree/family-tree.svg
\`\`\`

Graph summary:

- People: ${(graph.nodes || []).length}
- Relationships: ${(graph.edges || []).length}
`;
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

  const files = Array.isArray(agentResult.files) ? [...agentResult.files] : [];
  if (!files.length) {
    throw new Error("SandboxAgent returned no artifact files.");
  }

  for (const artifact of files) {
    if (!artifact?.path || typeof artifact.content !== "string") continue;
    await writeRunFile(runDir, artifact.path, artifact.content);
  }

  const graphFile = files.find((artifact) => artifact.path === "output/family-ties-vault/graph.json");
  if (!graphFile) {
    await writeRunFile(runDir, "debug-generation-failure.json", JSON.stringify({
      error: "SandboxAgent did not generate output/family-ties-vault/graph.json.",
      files: files.map((artifact) => artifact.path).sort(),
      log: agentResult.log || [],
      finalStats: agentResult.stats || null
    }, null, 2));
    throw new Error("SandboxAgent did not generate output/family-ties-vault/graph.json.");
  }

  const graph = parseArtifactJson(graphFile.content);
  const generatedPeople = listVaultFiles(files, "People");
  const graphPeople = Array.isArray(graph.nodes) ? graph.nodes.filter((node) => node?.id).length : 0;
  const graphRelationships = Array.isArray(graph.edges) ? graph.edges.length : 0;

  if (!generatedPeople.length || !graphPeople || !graphRelationships) {
    await writeRunFile(runDir, "debug-generation-failure.json", JSON.stringify({
      error: "SandboxAgent under-generated artifacts: expected person notes plus a non-empty graph.json.",
      files: files.map((artifact) => artifact.path).sort(),
      peopleFiles: generatedPeople,
      graphPeople,
      graphRelationships,
      log: agentResult.log || [],
      finalStats: agentResult.stats || null
    }, null, 2));
    throw new Error(
      "SandboxAgent under-generated artifacts: expected person notes plus a non-empty graph.json."
    );
  }

  const log = Array.isArray(agentResult.log) ? agentResult.log : ["SandboxAgent completed the run."];
  const reviewQueue = Array.isArray(agentResult.reviewQueue) ? agentResult.reviewQueue : [];
  const repairedArtifacts = [];

  const renderedTree = renderGraphTreeSvg(graph);
  upsertArtifact(files, "output/tree/family-tree.svg", renderedTree);
  if (!files.some((artifact) => artifact.path === "output/family-ties-vault/family-tree.md")) {
    repairedArtifacts.push("output/family-ties-vault/family-tree.md");
  }
  upsertArtifact(files, "output/family-ties-vault/family-tree.md", renderFamilyTreeNote({ family, graph }));

  if (!files.some((artifact) => artifact.path === "output/family-ties-vault/index.md")) {
    repairedArtifacts.push("output/family-ties-vault/index.md");
    upsertArtifact(files, "output/family-ties-vault/index.md", renderVaultIndex({ family, graph, files, reviewQueue }));
  }

  if (!files.some((artifact) => artifact.path === "audit-log.json")) {
    repairedArtifacts.push("audit-log.json");
    upsertArtifact(files, "audit-log.json", JSON.stringify({
      run: "completed",
      repairedArtifacts,
      note: "Family Ties harness ensured stable demo artifacts after SandboxAgent file generation."
    }, null, 2));
  }

  for (const artifact of files) {
    if (!artifact?.path || typeof artifact.content !== "string") continue;
    await writeRunFile(runDir, artifact.path, artifact.content);
  }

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
      const packetManifest = loadPacketManifest();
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
