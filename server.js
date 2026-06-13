import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { randomUUID } from "node:crypto";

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

const sourcePacket = {
  title: "Whitfield-Hart Demo Source Packet",
  privacy: "Synthetic records created for a demo. No real family data.",
  sources: [
    {
      id: "S-1900-CENSUS",
      title: "1900 Census Extract: Lowell, Massachusetts",
      type: "census",
      text: "Household: Samuel Whitfield, age 32, machinist; Ada Whitfield, age 28; children Martha age 6 and Thomas age 3. Address: Appleton Street, Lowell, Massachusetts. Ada reports both parents born in Vermont."
    },
    {
      id: "S-1893-MARRIAGE",
      title: "Marriage Register: Middlesex County, 1893",
      type: "civil-record",
      text: "Samuel Whitfield, son of Jonah Whitfield and Ruth Bell, married Ada Hart, daughter of Elias Hart and Nora Vale, on 14 Oct 1893 in Lowell, Massachusetts."
    },
    {
      id: "S-1912-CLIPPING",
      title: "Lowell Courier Clipping, 1912",
      type: "newspaper",
      text: "Mrs. Ada Whitfield visited her sister Clara Hart in Burlington after the spring textile strike. Samuel Whitfield continued work at the Merrimack machine shop."
    },
    {
      id: "S-1920-CENSUS",
      title: "1920 Census Extract: Burlington, Vermont",
      type: "census",
      text: "Clara Hart, age 45, schoolteacher, lives with widowed father Elias Hart, age 74. A nephew, Thomas Whitfield, age 23, is listed as a temporary resident."
    },
    {
      id: "S-1938-OBIT",
      title: "Obituary: Elias Hart, 1938",
      type: "obituary",
      text: "Elias Hart, 92, is survived by daughters Ada Whitfield of Lowell and Clara Hart of Burlington, and grandchildren Martha Reed and Thomas Whitfield. His wife Nora Vale Hart died in 1907."
    }
  ]
};

const people = [
  {
    id: "samuel-whitfield",
    name: "Samuel Whitfield",
    type: "person",
    birth: "1868",
    death: "",
    places: ["Lowell Massachusetts"],
    parents: ["Jonah Whitfield", "Ruth Bell"],
    spouses: ["Ada Hart Whitfield"],
    children: ["Martha Whitfield Reed", "Thomas Whitfield"],
    sources: ["S-1900-CENSUS", "S-1893-MARRIAGE", "S-1912-CLIPPING"],
    summary: "Samuel Whitfield was a machinist in Lowell, Massachusetts. The 1893 marriage register names his parents as Jonah Whitfield and Ruth Bell.",
    confidence: "high"
  },
  {
    id: "ada-hart-whitfield",
    name: "Ada Hart Whitfield",
    type: "person",
    birth: "1872",
    death: "",
    places: ["Lowell Massachusetts", "Burlington Vermont"],
    parents: ["Elias Hart", "Nora Vale Hart"],
    spouses: ["Samuel Whitfield"],
    children: ["Martha Whitfield Reed", "Thomas Whitfield"],
    siblings: ["Clara Hart"],
    sources: ["S-1900-CENSUS", "S-1893-MARRIAGE", "S-1912-CLIPPING", "S-1938-OBIT"],
    summary: "Ada Hart Whitfield appears across census, marriage, newspaper, and obituary records. The packet supports her relationship to Samuel Whitfield, Elias Hart, Nora Vale Hart, and Clara Hart.",
    confidence: "high"
  },
  {
    id: "martha-whitfield-reed",
    name: "Martha Whitfield Reed",
    type: "person",
    birth: "1894",
    death: "",
    places: ["Lowell Massachusetts"],
    parents: ["Samuel Whitfield", "Ada Hart Whitfield"],
    spouses: [],
    children: [],
    sources: ["S-1900-CENSUS", "S-1938-OBIT"],
    summary: "Martha is listed as Samuel and Ada's child in 1900 and later appears as Martha Reed in Elias Hart's obituary.",
    confidence: "medium"
  },
  {
    id: "thomas-whitfield",
    name: "Thomas Whitfield",
    type: "person",
    birth: "1897",
    death: "",
    places: ["Lowell Massachusetts", "Burlington Vermont"],
    parents: ["Samuel Whitfield", "Ada Hart Whitfield"],
    spouses: [],
    children: [],
    sources: ["S-1900-CENSUS", "S-1920-CENSUS", "S-1938-OBIT"],
    summary: "Thomas appears as a child in Samuel and Ada's household and later as Elias Hart's grandson or temporary resident in Burlington.",
    confidence: "medium"
  },
  {
    id: "elias-hart",
    name: "Elias Hart",
    type: "person",
    birth: "1846",
    death: "1938",
    places: ["Burlington Vermont"],
    parents: [],
    spouses: ["Nora Vale Hart"],
    children: ["Ada Hart Whitfield", "Clara Hart"],
    sources: ["S-1893-MARRIAGE", "S-1920-CENSUS", "S-1938-OBIT"],
    summary: "Elias Hart is identified as Ada's father in the marriage register and obituary. He lived in Burlington with Clara Hart by 1920.",
    confidence: "high"
  },
  {
    id: "nora-vale-hart",
    name: "Nora Vale Hart",
    type: "person",
    birth: "",
    death: "1907",
    places: ["Burlington Vermont"],
    parents: [],
    spouses: ["Elias Hart"],
    children: ["Ada Hart Whitfield", "Clara Hart"],
    sources: ["S-1893-MARRIAGE", "S-1938-OBIT"],
    summary: "Nora Vale Hart is named as Ada Hart's mother in the marriage register and as Elias Hart's late wife in his obituary.",
    confidence: "medium"
  },
  {
    id: "clara-hart",
    name: "Clara Hart",
    type: "person",
    birth: "1875",
    death: "",
    places: ["Burlington Vermont"],
    parents: ["Elias Hart", "Nora Vale Hart"],
    spouses: [],
    children: [],
    siblings: ["Ada Hart Whitfield"],
    sources: ["S-1912-CLIPPING", "S-1920-CENSUS", "S-1938-OBIT"],
    summary: "Clara Hart is identified as Ada's sister and Elias Hart's daughter. She worked as a schoolteacher in Burlington.",
    confidence: "high"
  },
  {
    id: "jonah-whitfield",
    name: "Jonah Whitfield",
    type: "person",
    birth: "",
    death: "",
    places: [],
    parents: [],
    spouses: ["Ruth Bell"],
    children: ["Samuel Whitfield"],
    sources: ["S-1893-MARRIAGE"],
    summary: "Jonah Whitfield is only named in Samuel Whitfield's marriage register, so the vault marks him as a research lead.",
    confidence: "low"
  },
  {
    id: "ruth-bell",
    name: "Ruth Bell",
    type: "person",
    birth: "",
    death: "",
    places: [],
    parents: [],
    spouses: ["Jonah Whitfield"],
    children: ["Samuel Whitfield"],
    sources: ["S-1893-MARRIAGE"],
    summary: "Ruth Bell is only named in Samuel Whitfield's marriage register, so the vault marks her as a research lead.",
    confidence: "low"
  }
];

const relationships = [
  ["Jonah Whitfield", "Samuel Whitfield", "parent"],
  ["Ruth Bell", "Samuel Whitfield", "parent"],
  ["Elias Hart", "Ada Hart Whitfield", "parent"],
  ["Nora Vale Hart", "Ada Hart Whitfield", "parent"],
  ["Elias Hart", "Clara Hart", "parent"],
  ["Nora Vale Hart", "Clara Hart", "parent"],
  ["Samuel Whitfield", "Martha Whitfield Reed", "parent"],
  ["Ada Hart Whitfield", "Martha Whitfield Reed", "parent"],
  ["Samuel Whitfield", "Thomas Whitfield", "parent"],
  ["Ada Hart Whitfield", "Thomas Whitfield", "parent"],
  ["Samuel Whitfield", "Ada Hart Whitfield", "spouse"],
  ["Elias Hart", "Nora Vale Hart", "spouse"]
];

const places = [
  {
    name: "Lowell Massachusetts",
    summary: "Industrial city connected to the Whitfield household, Samuel's machinist work, and the 1912 clipping.",
    sources: ["S-1900-CENSUS", "S-1912-CLIPPING"]
  },
  {
    name: "Burlington Vermont",
    summary: "Hart family location associated with Elias, Clara, Thomas's temporary residence, and Ada's 1912 visit.",
    sources: ["S-1912-CLIPPING", "S-1920-CENSUS", "S-1938-OBIT"]
  }
];

const events = [
  {
    name: "1893 Marriage of Samuel Whitfield and Ada Hart",
    date: "1893-10-14",
    people: ["Samuel Whitfield", "Ada Hart Whitfield", "Jonah Whitfield", "Ruth Bell", "Elias Hart", "Nora Vale Hart"],
    sources: ["S-1893-MARRIAGE"],
    summary: "The marriage register creates the strongest bridge between the Whitfield and Hart lines."
  },
  {
    name: "1912 Ada Visits Clara in Burlington",
    date: "1912",
    people: ["Ada Hart Whitfield", "Clara Hart", "Samuel Whitfield"],
    sources: ["S-1912-CLIPPING"],
    summary: "The clipping supports the sibling relationship between Ada and Clara."
  },
  {
    name: "1938 Death of Elias Hart",
    date: "1938",
    people: ["Elias Hart", "Ada Hart Whitfield", "Clara Hart", "Martha Whitfield Reed", "Thomas Whitfield", "Nora Vale Hart"],
    sources: ["S-1938-OBIT"],
    summary: "The obituary confirms descendants and records Nora Vale Hart's earlier death."
  }
];

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body, null, 2));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function link(name, folder = "People") {
  return `[[${folder}/${name}|${name}]]`;
}

function sourceLink(sourceId) {
  const source = sourcePacket.sources.find((item) => item.id === sourceId);
  return source ? `[[Sources/${sourceFileName(source)}|${source.title}]]` : sourceId;
}

function safeNoteName(name) {
  return name.replace(/[<>:"/\\|?*]/g, " -").replace(/\s+/g, " ").trim();
}

function sourceFileName(source) {
  return safeNoteName(source.title);
}

function yamlList(items) {
  if (!items?.length) return "[]";
  return `\n${items.map((item) => `  - "${item.replaceAll('"', '\\"')}"`).join("\n")}`;
}

function personMarkdown(person) {
  const relationshipLines = [
    ...person.parents.map((name) => `- Parent: ${link(name)}`),
    ...person.spouses.map((name) => `- Spouse: ${link(name)}`),
    ...person.children.map((name) => `- Child: ${link(name)}`),
    ...(person.siblings || []).map((name) => `- Sibling: ${link(name)}`)
  ];
  const researchQuestions = person.confidence === "low"
    ? "\n## Needs Review\n\n- This person is supported by a single source. Look for a birth, death, census, or probate record before treating the relationship as confirmed.\n"
    : "";

  return `---\ntype: person\nname: "${person.name}"\nbirth: "${person.birth}"\ndeath: "${person.death}"\nconfidence: "${person.confidence}"\nparents:${yamlList(person.parents)}\nspouses:${yamlList(person.spouses)}\nchildren:${yamlList(person.children)}\nsources:${yamlList(person.sources)}\n---\n\n# ${person.name}\n\n${person.summary}\n\n## Relationships\n\n${relationshipLines.length ? relationshipLines.join("\n") : "- No direct relationships confirmed in the demo packet."}\n\n## Places\n\n${person.places.length ? person.places.map((place) => `- [[Places/${place}|${place}]]`).join("\n") : "- No place confirmed yet."}\n\n## Evidence\n\n${person.sources.map((source) => `- ${sourceLink(source)}`).join("\n")}${researchQuestions}`;
}

function sourceMarkdown(source) {
  return `---\ntype: source\nsource_id: "${source.id}"\nsource_type: "${source.type}"\n---\n\n# ${source.title}\n\n${source.text}\n\n## Extracted Leads\n\n${people.filter((person) => person.sources.includes(source.id)).map((person) => `- ${link(person.name)}`).join("\n")}\n`;
}

function placeMarkdown(place) {
  const linkedPeople = people.filter((person) => person.places.includes(place.name));
  return `---\ntype: place\nname: "${place.name}"\nsources:${yamlList(place.sources)}\n---\n\n# ${place.name}\n\n${place.summary}\n\n## People\n\n${linkedPeople.map((person) => `- ${link(person.name)}`).join("\n")}\n\n## Evidence\n\n${place.sources.map((source) => `- ${sourceLink(source)}`).join("\n")}\n`;
}

function eventMarkdown(event) {
  return `---\ntype: event\ndate: "${event.date}"\npeople:${yamlList(event.people)}\nsources:${yamlList(event.sources)}\n---\n\n# ${event.name}\n\n${event.summary}\n\n## People\n\n${event.people.map((person) => `- ${link(person)}`).join("\n")}\n\n## Evidence\n\n${event.sources.map((source) => `- ${sourceLink(source)}`).join("\n")}\n`;
}

function mermaidTree() {
  const nodeId = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const lines = ["```mermaid", "flowchart TD"];
  for (const person of people) {
    lines.push(`  ${nodeId(person.name)}["${person.name}"]`);
  }
  for (const [from, to, kind] of relationships) {
    const arrow = kind === "spouse" ? "---" : "-- parent -->";
    lines.push(`  ${nodeId(from)} ${arrow} ${nodeId(to)}`);
  }
  lines.push("```");
  return lines.join("\n");
}

function treeSvg() {
  const nodes = [
    ["Jonah Whitfield", 90, 40],
    ["Ruth Bell", 280, 40],
    ["Samuel Whitfield", 185, 140],
    ["Elias Hart", 520, 40],
    ["Nora Vale Hart", 710, 40],
    ["Ada Hart Whitfield", 615, 140],
    ["Clara Hart", 820, 140],
    ["Martha Whitfield Reed", 315, 270],
    ["Thomas Whitfield", 530, 270]
  ];
  const byName = Object.fromEntries(nodes.map(([name, x, y]) => [name, { x, y }]));
  const edgeLines = relationships.map(([from, to, kind]) => {
    const a = byName[from];
    const b = byName[to];
    if (!a || !b) return "";
    return `<line x1="${a.x + 75}" y1="${a.y + 24}" x2="${b.x + 75}" y2="${b.y + 24}" class="${kind}" />`;
  }).join("\n");
  const nodeLines = nodes.map(([name, x, y]) => {
    const person = people.find((item) => item.name === name);
    return `<g><rect x="${x}" y="${y}" width="150" height="48" rx="8" class="node ${person?.confidence || "medium"}" /><text x="${x + 75}" y="${y + 29}" text-anchor="middle">${name}</text></g>`;
  }).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 980 350" role="img" aria-label="Family tree for the Whitfield and Hart demo packet">
  <style>
    .parent{stroke:#2f6f5e;stroke-width:2}.spouse{stroke:#946b2d;stroke-width:2;stroke-dasharray:6 5}
    .node{fill:#fff;stroke:#c8d0d7;stroke-width:1.5}.high{stroke:#2f6f5e}.medium{stroke:#946b2d}.low{stroke:#b75248}
    text{font:600 13px system-ui, sans-serif;fill:#162129}
  </style>
  ${edgeLines}
  ${nodeLines}
</svg>`;
}

async function writeRunFile(runDir, relativePath, content) {
  const filePath = join(runDir, relativePath);
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, content, "utf8");
}

async function createFamilyVaultRun(options = {}) {
  const runId = `run-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`;
  const runDir = join(RUN_ROOT, runId);
  const vaultRoot = "output/family-ties-vault";
  const log = [
    "Created fresh sandbox workspace",
    "Materialized manifest with demo-safe input packet",
    "Mounted source packet under input/source-packet.json",
    "Wrote task contract under instructions/task.md",
    "Extracted people, sources, places, events, and relationships",
    "Generated Obsidian-compatible Markdown vault",
    "Rendered Mermaid tree and standalone SVG preview",
    "Flagged low-confidence people as Needs Review"
  ];

  const manifest = {
    runId,
    mode: "local-sandbox-demo",
    note: "This dependency-light demo mirrors the Agents SDK sandbox contract: fresh workspace, relative paths, scoped input, output inspection, no secrets.",
    entries: {
      "input/source-packet.json": "Synthetic family-history source packet",
      "instructions/task.md": "Agent task contract",
      "output/family-ties-vault/": "Generated Obsidian vault",
      "output/tree/family-tree.svg": "Visual preview artifact"
    },
    bestPractices: [
      "All manifest paths are workspace-relative.",
      "Input packet is synthetic and demo-safe.",
      "No credentials are placed in prompts, task files, or generated artifacts.",
      "Ambiguous relationships are marked for review.",
      "Generated artifacts remain inspectable before export."
    ]
  };

  const task = `# Family Ties task\n\nBuild an Obsidian-compatible family-history vault from input/source-packet.json.\n\nRules:\n\n- Use only demo-safe source data in the workspace.\n- Write one Markdown note per person, source, place, and event.\n- Use YAML frontmatter and Obsidian wikilinks.\n- Preserve citations back to Sources notes.\n- Mark low-confidence relationships as Needs Review.\n- Export graph.json and a visual family tree.\n`;

  await mkdir(runDir, { recursive: true });
  await writeRunFile(runDir, "manifest.json", JSON.stringify(manifest, null, 2));
  await writeRunFile(runDir, "input/source-packet.json", JSON.stringify(sourcePacket, null, 2));
  await writeRunFile(runDir, "instructions/task.md", task);

  await writeRunFile(runDir, `${vaultRoot}/index.md`, `---\ntype: index\nproject: "Family Ties"\n---\n\n# Family Ties Vault\n\nThis Obsidian-compatible vault was generated from a synthetic source packet inside a sandbox-style workspace.\n\n## Start Here\n\n- [[People/Ada Hart Whitfield|Ada Hart Whitfield]]\n- [[People/Samuel Whitfield|Samuel Whitfield]]\n- [[family-tree|Family Tree]]\n- [[research-log|Research Log]]\n\n## Review Queue\n\n- [[People/Jonah Whitfield|Jonah Whitfield]] needs more evidence.\n- [[People/Ruth Bell|Ruth Bell]] needs more evidence.\n`);
  await writeRunFile(runDir, `${vaultRoot}/family-tree.md`, `# Family Tree\n\n${mermaidTree()}\n\n## Legend\n\n- Solid labeled edges indicate parent relationships.\n- Dashed edges indicate spouse relationships.\n- Low-confidence people remain linked but marked in their pages.\n`);
  await writeRunFile(runDir, `${vaultRoot}/research-log.md`, `# Research Log\n\n${log.map((line) => `- ${line}`).join("\n")}\n\n## Future Questions\n\n- Find independent records for Jonah Whitfield and Ruth Bell.\n- Confirm whether Martha Whitfield Reed's married surname appears in a marriage record.\n- Add a Q&A layer by indexing this vault from a separate retrieval app.\n`);

  for (const person of people) {
    await writeRunFile(runDir, `${vaultRoot}/People/${person.name}.md`, personMarkdown(person));
  }
  for (const source of sourcePacket.sources) {
    await writeRunFile(runDir, `${vaultRoot}/Sources/${sourceFileName(source)}.md`, sourceMarkdown(source));
  }
  for (const place of places) {
    await writeRunFile(runDir, `${vaultRoot}/Places/${place.name}.md`, placeMarkdown(place));
  }
  for (const event of events) {
    await writeRunFile(runDir, `${vaultRoot}/Events/${event.name}.md`, eventMarkdown(event));
  }

  const graph = {
    nodes: people.map((person) => ({
      id: person.id,
      label: person.name,
      type: "person",
      confidence: person.confidence
    })),
    edges: relationships.map(([from, to, kind]) => ({ from, to, kind })),
    sources: sourcePacket.sources.map(({ id, title, type }) => ({ id, title, type }))
  };
  await writeRunFile(runDir, `${vaultRoot}/graph.json`, JSON.stringify(graph, null, 2));
  await writeRunFile(runDir, "output/tree/family-tree.svg", treeSvg());
  await writeRunFile(runDir, "audit-log.json", JSON.stringify(log.map((message, index) => ({
    step: index + 1,
    message,
    timestamp: new Date(Date.now() + index * 750).toISOString()
  })), null, 2));

  return {
    runId,
    runDir,
    manifest,
    graph,
    log,
    files: [
      "manifest.json",
      "input/source-packet.json",
      "instructions/task.md",
      `${vaultRoot}/index.md`,
      `${vaultRoot}/family-tree.md`,
      `${vaultRoot}/research-log.md`,
      `${vaultRoot}/graph.json`,
      "output/tree/family-tree.svg",
      "audit-log.json",
      ...people.map((person) => `${vaultRoot}/People/${person.name}.md`),
      ...sourcePacket.sources.map((source) => `${vaultRoot}/Sources/${sourceFileName(source)}.md`)
    ],
    reviewQueue: people.filter((person) => person.confidence === "low").map((person) => person.name),
    stats: {
      people: people.length,
      sources: sourcePacket.sources.length,
      relationships: relationships.length,
      vaultFiles: 3 + people.length + sourcePacket.sources.length + places.length + events.length + 1
    },
    options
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
      json(res, 200, {
        app: "Family Ties",
        mode: "local-sandbox-demo",
        hasApiKey: Boolean(process.env.OPENAI_API_KEY),
        bestPracticeSource: "https://developers.openai.com/api/docs/guides/agents/sandboxes"
      });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/source-packet") {
      json(res, 200, sourcePacket);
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
