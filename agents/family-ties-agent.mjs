import { run } from "@openai/agents";
import {
  Manifest,
  SandboxAgent,
  file,
  filesystem,
  shell
} from "@openai/agents/sandbox";
import { UnixLocalSandboxClient } from "@openai/agents/sandbox/local";

const MODEL = process.env.OPENAI_MODEL || "gpt-5.5";

function taskMarkdown() {
  return `# Family Ties task

Build an Obsidian-compatible family-history vault from input/source-packet.json.

Rules:

- Use only the files in this sandbox workspace.
- Treat the input as public, fictional, or demo-safe records.
- You must use sandbox filesystem or shell tools to write artifacts as files. Do not only describe the files in your response.
- Before writing, read input/source-packet.json.
- Extract people, aliases/name changes, places, dates, events, spouses, parents, children, and siblings.
- Do not invent relationships. Mark uncertain people or relationships as low confidence.
- Write one Markdown note per person, source, place, and event.
- Use YAML frontmatter and Obsidian wikilinks.
- Preserve citations back to Sources notes.
- Export output/family-ties-vault/graph.json.
- Export output/tree/family-tree.svg.
- Export audit-log.json.
- Verify these paths exist before returning:
  - output/family-ties-vault/index.md
  - output/family-ties-vault/graph.json
  - output/family-ties-vault/family-tree.md
  - output/tree/family-tree.svg
  - audit-log.json

Required final metadata response:

After verifying the files exist, return only this JSON metadata:

{
  "log": ["step"],
  "reviewQueue": ["person or relationship"],
  "stats": { "people": 0, "sources": 0, "relationships": 0, "vaultFiles": 0 },
  "defaultPerson": "Name of the best first person note, if any"
}

The vault artifacts must be real files written in the sandbox workspace. The final JSON is only run metadata for the app UI; do not return file contents in JSON.`;
}

function extractJson(text) {
  const trimmed = String(text || "").trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```json\s*([\s\S]*?)```/i);
    if (fenced) return JSON.parse(fenced[1]);
    const first = trimmed.indexOf("{");
    const last = trimmed.lastIndexOf("}");
    if (first >= 0 && last > first) return JSON.parse(trimmed.slice(first, last + 1));
    throw new Error("Sandbox agent did not return parseable artifact JSON.");
  }
}

async function collectWorkspaceFiles(session, root = ".") {
  const files = [];
  const entries = await session.listDir({ path: root });

  for (const entry of entries) {
    if (entry.name === ".keep") continue;
    if (entry.type === "dir") {
      files.push(...await collectWorkspaceFiles(session, entry.path));
      continue;
    }
    if (entry.type !== "file") continue;
    const content = await session.readFile({ path: entry.path });
    files.push({
      path: entry.path.replace(/^\.\//, ""),
      content: typeof content === "string" ? content : Buffer.from(content).toString("utf8")
    });
  }

  return files;
}

function requireArtifact(files, path) {
  if (!files.some((file) => file.path === path)) {
    throw new Error(`SandboxAgent did not create required artifact: ${path}`);
  }
}

export async function runFamilyTiesAgent({ sourcePacket, packetLabel }) {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is required to run the SandboxAgent demo.");
  }

  const task = taskMarkdown();
  const manifestJson = JSON.stringify({
    mode: "agents-sdk-sandbox",
    packetLabel,
    entries: {
      "input/source-packet.json": "Normalized source packet",
      "instructions/task.md": "Agent task contract",
      "output/family-ties-vault/": "Generated Obsidian vault",
      "output/tree/family-tree.svg": "Visual tree artifact"
    },
    bestPractices: [
      "Input is normalized before entering the sandbox.",
      "All paths are workspace-relative.",
      "No credentials are placed in prompts, input files, or generated artifacts.",
      "Generated artifacts remain inspectable before export.",
      "Uncertain relationships are marked for review."
    ]
  }, null, 2);

  const manifest = new Manifest({
    entries: {
      "manifest.json": file({ content: manifestJson }),
      "input/source-packet.json": file({
        content: JSON.stringify(sourcePacket, null, 2)
      }),
      "instructions/task.md": file({ content: task }),
      "output/family-ties-vault/.keep": file({ content: "" }),
      "output/tree/.keep": file({ content: "" })
    }
  });

  const agent = new SandboxAgent({
    name: "Family Ties Vault Builder",
    model: MODEL,
    instructions:
      "You are a careful genealogy research agent running inside a sandbox workspace. " +
      "You must use the sandbox tools to read the source packet and write linked Obsidian Markdown artifacts as real files in the workspace. " +
      "and return the exact summary JSON requested by instructions/task.md. " +
      "Do not use private data or invent unsupported relationships.",
    defaultManifest: manifest,
    capabilities: [filesystem(), shell()]
  });

  const client = new UnixLocalSandboxClient();
  const session = await client.create({ manifest });

  try {
    const result = await run(
      agent,
      "Build the Family Ties vault from the sandbox workspace now. Use tools to read input/source-packet.json, write all required files, verify they exist, then return the final JSON summary.",
      {
        maxTurns: 20,
        sandbox: {
          session
        }
      }
    );

    const summary = extractJson(result.finalOutput);
    const files = await collectWorkspaceFiles(session);
    requireArtifact(files, "output/family-ties-vault/index.md");
    requireArtifact(files, "output/family-ties-vault/graph.json");
    requireArtifact(files, "output/tree/family-tree.svg");
    requireArtifact(files, "audit-log.json");

    return {
      ...summary,
      files
    };
  } finally {
    await session.close?.();
  }
}
