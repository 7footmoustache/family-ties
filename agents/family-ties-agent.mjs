import { run, tool } from "@openai/agents";
import {
  Manifest,
  SandboxAgent,
  file
} from "@openai/agents/sandbox";
import { UnixLocalSandboxClient } from "@openai/agents/sandbox/local";

const MODEL = process.env.OPENAI_MODEL || "gpt-5.5";
const GRAPH_RELATIONSHIP_TYPES = new Set(["parent-child", "spouse", "sibling"]);

function slugFileName(value, fallback = "Untitled") {
  return String(value || fallback)
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120) || fallback;
}

function yamlString(value) {
  return JSON.stringify(String(value || ""));
}

function listYaml(values = []) {
  const items = [...new Set(values.filter(Boolean).map(String))];
  return items.length ? items.map((item) => `  - ${yamlString(item)}`).join("\n") : "  []";
}

function mdLink(folder, name) {
  const label = String(name || "").trim();
  return label ? `[[${folder}/${slugFileName(label)}|${label}]]` : "";
}

function firstText(...values) {
  for (const value of values) {
    if (typeof value === "string" || typeof value === "number") {
      const text = String(value).trim();
      if (text) return text;
    }
  }
  return "";
}

function itemName(value) {
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (!value || typeof value !== "object") return "";
  return firstText(
    value.name,
    value.fullName,
    value.displayName,
    value.label,
    value.title,
    value.id
  );
}

function normalizeReviewItem(item) {
  if (typeof item === "string" || typeof item === "number") return String(item).trim();
  if (!item || typeof item !== "object") return "";

  const subject = firstText(
    item.subject,
    item.person,
    item.relationship,
    item.claim,
    item.question,
    item.name,
    item.title
  );
  const issue = firstText(
    item.issue,
    item.reason,
    item.note,
    item.details,
    item.description,
    item.summary,
    item.action,
    item.recommendation
  );
  const confidence = firstText(item.confidence);
  const detail = [subject, issue].filter(Boolean).join(": ");
  if (detail) {
    return [detail, confidence ? `(${confidence} confidence)` : ""].filter(Boolean).join(" ");
  }

  return Object.entries(item)
    .flatMap(([key, value]) => {
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
        return `${key}: ${value}`;
      }
      if (Array.isArray(value)) {
        const values = value.map(itemName).filter(Boolean);
        return values.length ? `${key}: ${values.join(", ")}` : [];
      }
      return [];
    })
    .join("; ");
}

function normalizePlace(place) {
  const name = itemName(place);
  if (!name) return null;
  return {
    name,
    notes: typeof place === "object" && place
      ? firstText(place.notes, place.summary, place.description)
      : ""
  };
}

function normalizeEvent(event, index) {
  if (typeof event === "string" || typeof event === "number") {
    const title = String(event).trim();
    return title ? { title, date: "", summary: "", people: [] } : null;
  }
  if (!event || typeof event !== "object") return null;

  const date = firstText(event.date, event.year, event.when);
  const kind = firstText(event.eventType, event.type, event.event, event.label);
  const explicitTitle = firstText(event.title, event.name);
  const summary = firstText(event.summary, event.notes, event.description, event.text);
  const title = explicitTitle || [date, kind].filter(Boolean).join(" ") || `Event ${index + 1}`;
  const rawPeople = Array.isArray(event.people)
    ? event.people
    : Array.isArray(event.participants)
      ? event.participants
      : [];

  return {
    title,
    date,
    summary,
    people: rawPeople.map(itemName).filter(Boolean)
  };
}

function normalizeRelationship(relationship = {}) {
  const from = relationship.from || relationship.source || relationship.parent || relationship.person1 || "";
  const to = relationship.to || relationship.target || relationship.child || relationship.person2 || "";
  return {
    from: String(from).trim(),
    to: String(to).trim(),
    type: String(relationship.type || "").trim(),
    confidence: String(relationship.confidence || "medium").trim(),
    sources: Array.isArray(relationship.sources) ? relationship.sources.map(String) : []
  };
}

function isGeneratedPersonId(value) {
  return /^P[-_][A-Z0-9_-]+$/.test(String(value || "").trim());
}

function personDisplayName(person = {}) {
  const candidates = [
    person.fullName,
    person.displayName,
    person.label,
    person.preferredName,
    person.name,
    person.id
  ].map((value) => String(value || "").trim()).filter(Boolean);
  const named = candidates.find((value) => !isGeneratedPersonId(value));
  return named || candidates[0] || "";
}

function normalizeVaultData(input = {}) {
  const people = Array.isArray(input.people) ? input.people : [];
  const sources = Array.isArray(input.sources) ? input.sources : [];
  const places = (Array.isArray(input.places) ? input.places : []).map(normalizePlace).filter(Boolean);
  const rawEvents = Array.isArray(input.events) ? input.events : [];
  const personIds = new Map();

  for (const person of people) {
    const displayName = personDisplayName(person);
    if (!displayName) continue;
    for (const key of [person.id, person.name, person.fullName, person.displayName, person.label, person.preferredName]) {
      const value = String(key || "").trim();
      if (value) personIds.set(value, displayName);
    }
  }

  const relationships = (Array.isArray(input.relationships) ? input.relationships : [])
    .map(normalizeRelationship)
    .map((relationship) => ({
      ...relationship,
      from: personIds.get(relationship.from) || relationship.from,
      to: personIds.get(relationship.to) || relationship.to
    }))
    .filter((relationship) => relationship.from && relationship.to && relationship.type);
  const unsupportedRelationships = relationships.filter((relationship) => !GRAPH_RELATIONSHIP_TYPES.has(relationship.type));
  const graphRelationships = relationships.filter((relationship) => GRAPH_RELATIONSHIP_TYPES.has(relationship.type));
  const events = rawEvents
    .map(normalizeEvent)
    .filter(Boolean)
    .map((event) => ({
      ...event,
      people: event.people.map((person) => personIds.get(person) || person)
    }));

  const names = new Set(people.map(personDisplayName).filter(Boolean));
  for (const relationship of graphRelationships) {
    names.add(relationship.from);
    names.add(relationship.to);
  }
  const peopleByName = new Map();
  for (const person of people) {
    const name = personDisplayName(person);
    if (name && !peopleByName.has(name)) peopleByName.set(name, person);
  }

  const reviewQueue = [
    ...(Array.isArray(input.reviewQueue) ? input.reviewQueue.map(normalizeReviewItem) : []),
    ...graphRelationships
      .filter((relationship) => relationship.confidence.toLowerCase() === "low")
      .map((relationship) => (
        `${relationship.from} -> ${relationship.to}: ${relationship.type} relationship (low confidence)`
      )),
    ...unsupportedRelationships.map((relationship) => (
      `${relationship.from} -> ${relationship.to} uses unsupported graph relationship type "${relationship.type}"; kept for review instead of graph export.`
    ))
  ].filter(Boolean);

  return {
    title: String(input.title || "Family Ties Vault").trim(),
    defaultPerson: String(personIds.get(input.defaultPerson) || input.defaultPerson || personDisplayName(people[0]) || [...names][0] || "").trim(),
    people: [...names].map((name) => ({
      name,
      aliases: Array.isArray(peopleByName.get(name)?.aliases)
        ? peopleByName.get(name).aliases.map(String).filter((alias) => alias !== name && !isGeneratedPersonId(alias))
        : [],
      notes: String(peopleByName.get(name)?.notes || peopleByName.get(name)?.summary || "").trim(),
      sources: Array.isArray(peopleByName.get(name)?.sources)
        ? peopleByName.get(name).sources.map(String)
        : []
    })),
    sources,
    places,
    events,
    relationships: graphRelationships,
    reviewQueue: [...new Set(reviewQueue)]
  };
}

function renderGraph(data) {
  return {
    nodes: data.people.map((person) => ({ id: person.name, type: "person" })),
    edges: data.relationships.map((relationship) => ({
      source: relationship.from,
      target: relationship.to,
      type: relationship.type,
      confidence: relationship.confidence,
      sources: relationship.sources
    }))
  };
}

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&apos;"
  }[char]));
}

function renderFamilyTreeSvgFromGraph(graph = {}) {
  const people = (graph.nodes || []).map((node) => node.id).filter(Boolean).sort((a, b) => a.localeCompare(b));
  const edges = (graph.edges || []).map((edge) => ({
    from: edge.from || edge.source,
    to: edge.to || edge.target,
    type: edge.type
  })).filter((edge) => edge.from && edge.to);

  if (!people.length) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 320"><rect width="760" height="320" fill="#fbfcfd"/><text x="380" y="160" text-anchor="middle" font-family="Inter, Segoe UI, sans-serif" font-size="16" fill="#667481">No people available</text></svg>`;
  }

  const parentEdges = edges.filter((edge) => edge.type === "parent-child");
  const generation = Object.fromEntries(people.map((person) => [person, 0]));
  for (let i = 0; i < people.length; i += 1) {
    for (const edge of parentEdges) {
      generation[edge.to] = Math.max(generation[edge.to] || 0, (generation[edge.from] || 0) + 1);
    }
  }

  const levels = [...new Set(Object.values(generation))].sort((a, b) => a - b);
  const card = { width: 160, height: 58 };
  const gapX = 34;
  const gapY = 96;
  const pad = 42;
  const rows = levels.map((level) => people.filter((person) => generation[person] === level).sort((a, b) => a.localeCompare(b)));
  const maxColumns = Math.max(...rows.map((row) => row.length));
  const width = Math.max(760, pad * 2 + maxColumns * card.width + Math.max(0, maxColumns - 1) * gapX);
  const height = Math.max(340, pad * 2 + rows.length * card.height + Math.max(0, rows.length - 1) * gapY);
  const positions = {};

  rows.forEach((row, rowIndex) => {
    const rowWidth = row.length * card.width + Math.max(0, row.length - 1) * gapX;
    let x = (width - rowWidth) / 2;
    const y = pad + rowIndex * (card.height + gapY);
    for (const person of row) {
      positions[person] = { x, y };
      x += card.width + gapX;
    }
  });

  const lines = parentEdges.map((edge) => {
    const from = positions[edge.from];
    const to = positions[edge.to];
    if (!from || !to) return "";
    const x1 = from.x + card.width / 2;
    const y1 = from.y + card.height;
    const x2 = to.x + card.width / 2;
    const y2 = to.y;
    const midY = y1 + Math.max(24, (y2 - y1) / 2);
    return `<path d="M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}" stroke="#6f7d88" stroke-width="2" fill="none"/>`;
  }).join("");

  const spouseLines = edges.filter((edge) => edge.type === "spouse").map((edge) => {
    const from = positions[edge.from];
    const to = positions[edge.to];
    if (!from || !to || from.y !== to.y) return "";
    const y = from.y + card.height / 2;
    const x1 = Math.min(from.x, to.x) + card.width;
    const x2 = Math.max(from.x, to.x);
    return `<path d="M ${x1} ${y} L ${x2} ${y}" stroke="#9aa8b3" stroke-width="2" stroke-dasharray="5 4" fill="none"/>`;
  }).join("");

  const cards = people.map((person) => {
    const position = positions[person];
    const words = person.split(/\s+/);
    const first = words.slice(0, Math.ceil(words.length / 2)).join(" ");
    const second = words.slice(Math.ceil(words.length / 2)).join(" ");
    return `<g><rect x="${position.x}" y="${position.y}" width="${card.width}" height="${card.height}" rx="8" fill="#fff" stroke="#b9c8d3" stroke-width="1.5"/><text x="${position.x + card.width / 2}" y="${position.y + 24}" text-anchor="middle" font-family="Inter, Segoe UI, sans-serif" font-size="12.5" font-weight="700" fill="#14212b"><tspan x="${position.x + card.width / 2}">${escapeXml(first)}</tspan>${second ? `<tspan x="${position.x + card.width / 2}" dy="15">${escapeXml(second)}</tspan>` : ""}</text></g>`;
  }).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Generated family tree"><rect width="${width}" height="${height}" fill="#fbfcfd"/>${lines}${spouseLines}${cards}</svg>`;
}

function taskMarkdown() {
  return `# Family Ties task

Build an Obsidian-compatible family-history vault from input/source-packet.json.

Rules:

- Use only the source packet returned by read_source_packet.
- Treat the input as public, fictional, or demo-safe records.
- You must use write_vault_bundle to write vault artifacts as files. Do not hand-write person/source/place/event notes separately.
- Before writing, call read_source_packet.
- Extract people, aliases/name changes, places, dates, events, spouses, parents, children, and siblings.
- Do not invent relationships. Mark uncertain people or relationships as low confidence.
- Use the write_vault_bundle tool after extraction so Markdown, graph.json, family-tree.md, family-tree.svg, and audit-log.json are written deterministically.
- Call validate_vault_artifacts before the final response. If validation fails, repair the workspace and validate again.
- Write one Markdown note per person, source, place, and event.
- Use YAML frontmatter and Obsidian wikilinks.
- Preserve citations back to Sources notes.
- Export output/family-ties-vault/graph.json.
- In graph.json, use nodes shaped like { "id": "Person Name", "type": "person" } and relationship edges with type values "parent-child", "spouse", or "sibling". Parent-child edges must point from parent to child.
- Export output/tree/family-tree.svg.
- The SVG must be a real leveled visual family tree, not a text summary. Use a root <svg> with a viewBox, person boxes arranged in generations from top to bottom, spouse connectors on the same level, and parent-child connectors down to the next level. Use readable text labels and keep all nodes inside the viewBox.
- The SVG must reflect the same people and relationships as output/family-ties-vault/graph.json.
- Export audit-log.json.
- Verify these paths exist before returning:
  - output/family-ties-vault/index.md
  - output/family-ties-vault/graph.json
  - output/family-ties-vault/family-tree.md
  - output/family-ties-vault/research-log.md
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

function summarizeFiles(files) {
  return files.map((artifact) => artifact.path).sort().join("\n");
}

function hasUsableVault(files) {
  const hasGraph = files.some((artifact) => artifact.path === "output/family-ties-vault/graph.json");
  const hasTree = files.some((artifact) => artifact.path === "output/tree/family-tree.svg");
  const hasIndex = files.some((artifact) => artifact.path === "output/family-ties-vault/index.md");
  const hasResearchLog = files.some((artifact) => artifact.path === "output/family-ties-vault/research-log.md");
  const hasPerson = files.some((artifact) => (
    artifact.path.startsWith("output/family-ties-vault/People/") &&
    artifact.path.endsWith(".md")
  ));

  return hasGraph && hasTree && hasIndex && hasResearchLog && hasPerson;
}

function deriveRunMetadata(summary, files, sourcePacket) {
  const graphFile = files.find((artifact) => artifact.path === "output/family-ties-vault/graph.json");
  let graph = { nodes: [], edges: [] };
  if (graphFile) {
    try {
      graph = JSON.parse(graphFile.content);
    } catch {
      graph = { nodes: [], edges: [] };
    }
  }

  const peopleFiles = files
    .map((artifact) => artifact.path)
    .filter((path) => path.startsWith("output/family-ties-vault/People/") && path.endsWith(".md"));
  const firstPerson = peopleFiles[0]
    ?.replace("output/family-ties-vault/People/", "")
    .replace(/\.md$/, "");
  const auditFile = files.find((artifact) => artifact.path === "audit-log.json");
  let artifactReviewQueue = [];
  if (auditFile) {
    try {
      const audit = JSON.parse(auditFile.content);
      artifactReviewQueue = Array.isArray(audit.reviewQueue)
        ? audit.reviewQueue.map(normalizeReviewItem).filter(Boolean)
        : [];
    } catch {
      artifactReviewQueue = [];
    }
  }
  const summaryReviewQueue = Array.isArray(summary.reviewQueue)
    ? summary.reviewQueue.map(normalizeReviewItem).filter(Boolean)
    : [];

  return {
    log: Array.isArray(summary.log) && summary.log.length
      ? summary.log
      : ["Read source packet", "Wrote vault with structured tools", "Validated generated artifacts"],
    reviewQueue: summaryReviewQueue.length ? summaryReviewQueue : artifactReviewQueue,
    stats: summary.stats || {
      people: graph.nodes?.length || peopleFiles.length,
      sources: Array.isArray(sourcePacket.sources) ? sourcePacket.sources.length : 0,
      relationships: graph.edges?.length || 0,
      vaultFiles: files.filter((artifact) => artifact.path.startsWith("output/family-ties-vault/")).length
    },
    defaultPerson: summary.defaultPerson || firstPerson || ""
  };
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

async function writeSessionFile(session, path, content) {
  await session.materializeEntry({
    path,
    entry: file({ content })
  });
}

function createVaultTools(session) {
  const readSourcePacket = tool({
    name: "read_source_packet",
    description:
      "Read and return the normalized source packet from input/source-packet.json. Call this before extracting genealogy data.",
    strict: false,
    parameters: {
      type: "object",
      additionalProperties: true,
      properties: {}
    },
    execute: async () => {
      const content = await session.readFile({ path: "input/source-packet.json" });
      return JSON.parse(typeof content === "string" ? content : Buffer.from(content).toString("utf8"));
    }
  });

  const writeVaultBundle = tool({
    name: "write_vault_bundle",
    description:
      "Write the complete Family Ties Obsidian vault from structured genealogy data. Use this after extracting people, sources, places, events, relationships, and review items from input/source-packet.json.",
    strict: false,
    parameters: {
      type: "object",
      additionalProperties: true,
      required: ["data"],
      properties: {
        data: {
          type: "object",
          additionalProperties: true,
          description:
            "Structured vault data with title, people, sources, places, events, relationships, reviewQueue, and defaultPerson."
        }
      }
    },
    execute: async (input) => {
      const data = normalizeVaultData(input?.data || input);
      const graph = renderGraph(data);
      const sourceById = new Map(data.sources.map((source) => [String(source.id || source.title || ""), source]));

      for (const source of data.sources) {
        const id = String(source.id || source.title || "source").trim();
        const title = String(source.title || id).trim();
        await writeSessionFile(session, `output/family-ties-vault/Sources/${slugFileName(id)}.md`, `---
type: source
id: ${yamlString(id)}
title: ${yamlString(title)}
source_type: ${yamlString(source.type || "")}
---

# ${title}

${String(source.text || source.summary || "").trim()}
`);
      }

      for (const person of data.people) {
        const personRelationships = data.relationships.filter((relationship) => (
          relationship.from === person.name || relationship.to === person.name
        ));
        const relationshipLines = personRelationships.map((relationship) => {
          const other = relationship.from === person.name ? relationship.to : relationship.from;
          return `- ${relationship.type}: ${mdLink("People", other)}${relationship.confidence ? ` (${relationship.confidence})` : ""}`;
        });
        const sourceLines = person.sources
          .map((sourceId) => sourceById.has(sourceId) ? `- [[Sources/${slugFileName(sourceId)}|${sourceId}]]` : `- ${sourceId}`);

        await writeSessionFile(session, `output/family-ties-vault/People/${slugFileName(person.name)}.md`, `---
type: person
name: ${yamlString(person.name)}
aliases:
${listYaml(person.aliases)}
sources:
${listYaml(person.sources)}
---

# ${person.name}

${person.notes || "Extracted from the provided source packet."}

## Relationships

${relationshipLines.length ? relationshipLines.join("\n") : "- None identified."}

## Sources

${sourceLines.length ? sourceLines.join("\n") : "- None cited."}
`);
      }

      for (const place of data.places) {
        const name = String(place.name || place).trim();
        if (!name) continue;
        await writeSessionFile(session, `output/family-ties-vault/Places/${slugFileName(name)}.md`, `---
type: place
name: ${yamlString(name)}
---

# ${name}

${String(place.notes || "").trim() || "Place mentioned in the source packet."}
`);
      }

      for (const event of data.events) {
        const title = String(event.title || event.name || "Event").trim();
        await writeSessionFile(session, `output/family-ties-vault/Events/${slugFileName(title)}.md`, `---
type: event
title: ${yamlString(title)}
date: ${yamlString(event.date || "")}
---

# ${title}

${String(event.summary || event.notes || "").trim() || "Event extracted from the source packet."}

## People

${Array.isArray(event.people) && event.people.length ? event.people.map((person) => `- ${mdLink("People", person)}`).join("\n") : "- None listed."}
`);
      }

      const treeSvg = renderFamilyTreeSvgFromGraph(graph);
      await writeSessionFile(session, "output/family-ties-vault/graph.json", JSON.stringify(graph, null, 2));
      await writeSessionFile(session, "output/tree/family-tree.svg", treeSvg);
      await writeSessionFile(session, "output/family-ties-vault/family-tree.md", `---
type: family-tree
---

# Family Tree

Visual tree: \`output/tree/family-tree.svg\`

- People: ${graph.nodes.length}
- Relationships: ${graph.edges.length}
`);
      await writeSessionFile(session, "output/family-ties-vault/research-log.md", `---
type: research-log
---

# Research Log

## Review Queue

${data.reviewQueue.length ? data.reviewQueue.map((item) => `- ${item}`).join("\n") : "- No review items reported."}

## Run Notes

- Source packet was read with \`read_source_packet\`.
- Vault artifacts were written with \`write_vault_bundle\`.
- Graph export is limited to parent-child, spouse, and sibling relationships.
`);
      await writeSessionFile(session, "output/family-ties-vault/index.md", `---
type: vault-index
title: ${yamlString(data.title)}
---

# ${data.title}

## People

${data.people.map((person) => `- ${mdLink("People", person.name)}`).join("\n")}

## Sources

${data.sources.map((source) => `- [[Sources/${slugFileName(source.id || source.title)}|${source.title || source.id}]]`).join("\n") || "- None generated."}

## Places

${data.places.map((place) => `- [[Places/${slugFileName(place.name || place)}|${place.name || place}]]`).join("\n") || "- None generated."}

## Events

${data.events.map((event) => `- [[Events/${slugFileName(event.title || event.name)}|${event.title || event.name}]]`).join("\n") || "- None generated."}

## Review Queue

${data.reviewQueue.length ? data.reviewQueue.map((item) => `- ${item}`).join("\n") : "- No review items reported."}
`);
      await writeSessionFile(session, "audit-log.json", JSON.stringify({
        run: "completed",
        tool: "write_vault_bundle",
        people: graph.nodes.length,
        relationships: graph.edges.length,
        reviewQueue: data.reviewQueue
      }, null, 2));

      return {
        ok: true,
        defaultPerson: data.defaultPerson,
        people: graph.nodes.length,
        relationships: graph.edges.length,
        filesWritten: 7 + data.people.length + data.sources.length + data.places.length + data.events.length
      };
    }
  });

  const renderFamilyTreeSvg = tool({
    name: "render_family_tree_svg",
    description:
      "Render output/tree/family-tree.svg from graph data. Use this if graph.json exists or after constructing a graph.",
    strict: false,
    parameters: {
      type: "object",
      additionalProperties: true,
      required: ["graph"],
      properties: {
        graph: {
          type: "object",
          additionalProperties: true,
          description: "Graph with nodes and edges/source-target relationships."
        }
      }
    },
    execute: async (input) => {
      const svg = renderFamilyTreeSvgFromGraph(input?.graph || {});
      await writeSessionFile(session, "output/tree/family-tree.svg", svg);
      return { ok: true, path: "output/tree/family-tree.svg" };
    }
  });

  const validateVaultArtifacts = tool({
    name: "validate_vault_artifacts",
    description:
      "Validate that the Family Ties vault has required files, non-empty graph data, and person notes matching graph nodes. Always call this before returning final JSON.",
    strict: false,
    parameters: {
      type: "object",
      additionalProperties: true,
      properties: {}
    },
    execute: async () => {
      const files = await collectWorkspaceFiles(session);
      const paths = files.map((artifact) => artifact.path);
      const missing = [
        "output/family-ties-vault/index.md",
        "output/family-ties-vault/graph.json",
        "output/family-ties-vault/family-tree.md",
        "output/family-ties-vault/research-log.md",
        "output/tree/family-tree.svg",
        "audit-log.json"
      ].filter((path) => !paths.includes(path));
      const peopleFiles = paths.filter((path) => path.startsWith("output/family-ties-vault/People/") && path.endsWith(".md"));
      const graphFile = files.find((artifact) => artifact.path === "output/family-ties-vault/graph.json");
      let graph = { nodes: [], edges: [] };
      let graphError = "";

      if (graphFile) {
        try {
          graph = JSON.parse(graphFile.content);
        } catch (error) {
          graphError = error instanceof Error ? error.message : "Invalid graph JSON";
        }
      }

      const personNoteNames = new Set(peopleFiles.map((path) => path.replace("output/family-ties-vault/People/", "").replace(/\.md$/, "")));
      const missingPersonNotes = (graph.nodes || [])
        .map((node) => node.id)
        .filter(Boolean)
        .filter((name) => !personNoteNames.has(slugFileName(name)));
      const unsupportedRelationshipTypes = (graph.edges || [])
        .map((edge) => edge.type)
        .filter((type) => !GRAPH_RELATIONSHIP_TYPES.has(type));
      const ok = !missing.length &&
        !graphError &&
        !unsupportedRelationshipTypes.length &&
        peopleFiles.length > 0 &&
        (graph.nodes || []).length > 0 &&
        (graph.edges || []).length > 0;

      return {
        ok,
        missing,
        graphError,
        peopleFiles: peopleFiles.length,
        graphPeople: (graph.nodes || []).length,
        graphRelationships: (graph.edges || []).length,
        unsupportedRelationshipTypes,
        missingPersonNotes,
        files: paths.sort()
      };
    }
  });

  return [readSourcePacket, writeVaultBundle, renderFamilyTreeSvg, validateVaultArtifacts];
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

  const client = new UnixLocalSandboxClient();
  const session = await client.create({ manifest });
  const vaultTools = createVaultTools(session);

  const agent = new SandboxAgent({
    name: "Family Ties Vault Builder",
    model: MODEL,
    instructions:
      "You are a careful genealogy research agent running inside a sandbox workspace. " +
      "Call read_source_packet, extract structured genealogy data, then call write_vault_bundle exactly once to create the vault deterministically. " +
      "Use render_family_tree_svg only when you need to repair the SVG separately. " +
      "Always call validate_vault_artifacts before returning. If validation fails, repair the workspace and validate again. " +
      "Return the exact summary JSON requested by instructions/task.md. " +
      "Do not use private data or invent unsupported relationships.",
    defaultManifest: manifest,
    capabilities: [],
    tools: vaultTools
  });

  try {
    let result = await run(
      agent,
      "Build the Family Ties vault now. Call read_source_packet, extract the genealogy data, call write_vault_bundle once with the complete structured data, call validate_vault_artifacts, repair only if validation fails, then return the final JSON summary.",
      {
        maxTurns: 30,
        sandbox: {
          session
        }
      }
    );

    let files = await collectWorkspaceFiles(session);

    if (!hasUsableVault(files)) {
      result = await run(
        agent,
        "The previous attempt did not create the complete vault. Call read_source_packet again, then call write_vault_bundle with complete structured data. You must produce output/family-ties-vault/graph.json, output/family-ties-vault/index.md, at least one output/family-ties-vault/People/*.md note, output/family-ties-vault/family-tree.md, output/family-ties-vault/research-log.md, output/tree/family-tree.svg, and audit-log.json. Current files:\n\n" +
          summarizeFiles(files) +
          "\n\nAfter writing and verifying those exact paths, return only the required JSON metadata.",
        {
          maxTurns: 30,
          sandbox: {
            session
          }
        }
      );
      files = await collectWorkspaceFiles(session);
    }

    const summary = extractJson(result.finalOutput);
    const metadata = deriveRunMetadata(summary, files, sourcePacket);

    return {
      ...summary,
      ...metadata,
      files
    };
  } finally {
    await session.close?.();
  }
}
