const els = {
  setupStatus: document.querySelector("#setupStatus"),
  runStatus: document.querySelector("#runStatus"),
  familyPicker: document.querySelector("#familyPicker"),
  familyDescription: document.querySelector("#familyDescription"),
  packetStats: document.querySelector("#packetStats"),
  openPacketBuilder: document.querySelector("#openPacketBuilder"),
  closePacketBuilder: document.querySelector("#closePacketBuilder"),
  closePacketBuilderFooter: document.querySelector("#closePacketBuilderFooter"),
  drawerOverlay: document.querySelector("#drawerOverlay"),
  packetDrawer: document.querySelector("#packetDrawer"),
  useCustomPacket: document.querySelector("#useCustomPacket"),
  useCuratedPacket: document.querySelector("#useCuratedPacket"),
  customTitle: document.querySelector("#customTitle"),
  customSources: document.querySelector("#customSources"),
  addSource: document.querySelector("#addSource"),
  runDemo: document.querySelector("#runDemo"),
  resetDemo: document.querySelector("#resetDemo"),
  sources: document.querySelector("#sources"),
  runLog: document.querySelector("#runLog"),
  runId: document.querySelector("#runId"),
  runTimer: document.querySelector("#runTimer"),
  artifactStats: document.querySelector("#artifactStats"),
  artifactGrid: document.querySelector("#artifactGrid"),
  treePreview: document.querySelector("#treePreview"),
  treeModal: document.querySelector("#treeModal"),
  treeModalBackdrop: document.querySelector("#treeModalBackdrop"),
  treeModalCanvas: document.querySelector("#treeModalCanvas"),
  closeTreeModal: document.querySelector("#closeTreeModal"),
  filePicker: document.querySelector("#filePicker"),
  filePreview: document.querySelector("#filePreview")
};

let currentRun = null;
let demoFamilies = [];
let useCustomPacket = false;
let runStartedAt = 0;
let runTimerId = null;
const sourceTypes = ["census", "obituary", "marriage", "newspaper", "letter", "web-note", "other"];

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  }[char]));
}

function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return "0.0s";
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remainder}`;
}

function stopRunTimer(finalLabel) {
  if (runTimerId) {
    clearInterval(runTimerId);
    runTimerId = null;
  }
  if (finalLabel) {
    els.runTimer.textContent = finalLabel;
  }
}

function startRunTimer() {
  stopRunTimer();
  runStartedAt = performance.now();
  els.runTimer.textContent = "0.0s";
  runTimerId = setInterval(() => {
    els.runTimer.textContent = formatDuration(performance.now() - runStartedAt);
  }, 100);
}

function finishRunTimer() {
  const duration = formatDuration(performance.now() - runStartedAt);
  stopRunTimer(duration);
  return duration;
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

function renderGraphTree(graph = {}) {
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
    return "<p>Run the demo to render the visual tree.</p>";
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
    if (uniqueParents.length === 2) {
      addPair(uniqueParents[0], uniqueParents[1]);
    }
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
    units.push({
      id: `${a}::${b}`,
      people: [a, b],
      generation: Math.max(generation[a] || 0, generation[b] || 0)
    });
  }
  for (const person of people) {
    if (usedInUnit.has(person)) continue;
    units.push({
      id: person,
      people: [person],
      generation: generation[person] || 0
    });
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
    const row = byGeneration.get(level);
    const rowWidth = row.reduce((sum, unit) => sum + unitWidth(unit), 0) + Math.max(0, row.length - 1) * gapX;
    const startX = (width - rowWidth) / 2;
    const y = pad + levels.indexOf(level) * (card.height + gapY);
    let cursor = startX;
    for (const unit of row.sort((a, b) => a.people.join(" ").localeCompare(b.people.join(" ")))) {
      for (const [index, person] of unit.people.entries()) {
        positions[person] = {
          x: cursor + index * (card.width + spouseGap),
          y
        };
      }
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
    return `
      <g>
        <rect x="${x}" y="${y}" width="${card.width}" height="${card.height}" rx="8" fill="#ffffff" stroke="#b9c8d3" stroke-width="1.5"/>
        <circle cx="${x + 18}" cy="${y + 18}" r="5" fill="#1f6f5d"/>
        <text x="${x + card.width / 2}" y="${y + 25}" text-anchor="middle" font-family="Inter, Segoe UI, sans-serif" font-size="12.5" font-weight="700" fill="#14212b">${text}</text>
      </g>
    `;
  }).join("");

  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Family tree generated from graph data">
      <rect width="${width}" height="${height}" fill="#fbfcfd"/>
      ${childLines}
      ${spouseLines}
      ${cards}
    </svg>
  `;
}

async function loadStatus() {
  const response = await fetch("/api/status");
  const status = await response.json();
  if (!status.hasAgentsSdk) {
    els.setupStatus.textContent = "Run npm install";
  } else if (!status.hasApiKey) {
    els.setupStatus.textContent = "OPENAI_API_KEY required";
  } else {
    els.setupStatus.textContent = "SandboxAgent ready";
  }
}

async function loadSources() {
  if (useCustomPacket) {
    renderCustomPreview();
    return;
  }
  const packetId = els.familyPicker.value || "whitfield-hart-demo";
  const response = await fetch(`/api/source-packet?packet=${encodeURIComponent(packetId)}`);
  const packet = await response.json();
  els.sources.innerHTML = packet.sources.map((source) => `
    <article class="source-card">
      <div>
        <strong>${escapeHtml(source.title)}</strong>
        <span>${escapeHtml(source.type)}</span>
      </div>
      <p>${escapeHtml(source.text)}</p>
    </article>
  `).join("");
}

async function loadDemoFamilies() {
  const response = await fetch("/api/demo-families");
  demoFamilies = await response.json();
  els.familyPicker.innerHTML = demoFamilies.map((family) => `
    <option value="${escapeHtml(family.id)}">${escapeHtml(family.label)}</option>
  `).join("");
  renderSelectedFamily();
  await loadSources();
}

function renderSelectedFamily() {
  const family = demoFamilies.find((item) => item.id === els.familyPicker.value);
  if (!family) return;
  els.familyDescription.textContent = family.description;
  els.packetStats.textContent = `${family.sources} sources`;
  els.useCuratedPacket.hidden = true;
}

function addCustomSource(seed = {}) {
  const index = els.customSources.children.length + 1;
  const row = document.createElement("article");
  row.className = "custom-source";
  row.innerHTML = `
    <div class="custom-source-heading">
      <strong>Source ${index}</strong>
      <button type="button" class="remove-source" aria-label="Remove source">Remove</button>
    </div>
    <input class="custom-source-title" maxlength="140" placeholder="Source title" value="${escapeHtml(seed.title || "")}">
    <select class="custom-source-type" aria-label="Source type">
      ${sourceTypes.map((type) => `<option value="${type}" ${seed.type === type ? "selected" : ""}>${type}</option>`).join("")}
    </select>
    <input class="custom-source-date" maxlength="40" placeholder="Date, optional" value="${escapeHtml(seed.date || "")}">
    <input class="custom-source-url" maxlength="240" placeholder="Source URL, optional" value="${escapeHtml(seed.url || "")}">
    <textarea class="custom-source-text" maxlength="2200" placeholder="Excerpt or note text">${escapeHtml(seed.text || "")}</textarea>
  `;
  row.querySelector(".remove-source").addEventListener("click", () => {
    row.remove();
    renderCustomPreview();
  });
  for (const field of row.querySelectorAll("input, select, textarea")) {
    field.addEventListener("input", renderCustomPreview);
  }
  els.customSources.append(row);
}

function collectCustomPacket() {
  return {
    title: els.customTitle.value.trim() || "Custom Source Packet",
    sources: [...els.customSources.querySelectorAll(".custom-source")].map((row) => ({
      title: row.querySelector(".custom-source-title").value.trim(),
      type: row.querySelector(".custom-source-type").value,
      date: row.querySelector(".custom-source-date").value.trim(),
      url: row.querySelector(".custom-source-url").value.trim(),
      text: row.querySelector(".custom-source-text").value.trim()
    })).filter((source) => source.title && source.text)
  };
}

function renderCustomPreview() {
  const packet = collectCustomPacket();
  els.packetStats.textContent = `${packet.sources.length} custom sources`;
  els.familyDescription.textContent = useCustomPacket
    ? "Custom packet selected."
    : els.familyDescription.textContent;
  els.sources.innerHTML = packet.sources.length ? packet.sources.map((source) => `
    <article class="source-card">
      <div>
        <strong>${escapeHtml(source.title)}</strong>
        <span>${escapeHtml(source.type)}</span>
      </div>
      <p>${escapeHtml(source.text)}</p>
    </article>
  `).join("") : `<p class="empty-state">Add at least one titled source with excerpt text.</p>`;
}

function setPacketMode(custom) {
  useCustomPacket = custom;
  els.familyPicker.disabled = custom;
  els.useCuratedPacket.hidden = !custom;
  resetView();
  if (custom) {
    renderCustomPreview();
  } else {
    renderSelectedFamily();
    loadSources();
  }
}

function openDrawer() {
  els.drawerOverlay.hidden = false;
  els.packetDrawer.classList.add("is-open");
  els.packetDrawer.setAttribute("aria-hidden", "false");
  els.customTitle.focus();
}

function closeDrawer() {
  els.drawerOverlay.hidden = true;
  els.packetDrawer.classList.remove("is-open");
  els.packetDrawer.setAttribute("aria-hidden", "true");
  els.openPacketBuilder.focus();
}

function hasTreeSvg() {
  return Boolean(els.treePreview.querySelector("svg"));
}

function openTreeModal() {
  if (!hasTreeSvg()) return;
  els.treeModalCanvas.innerHTML = els.treePreview.innerHTML;
  els.treeModal.hidden = false;
  els.closeTreeModal.focus();
}

function closeTreeModal() {
  els.treeModal.hidden = true;
  els.treeModalCanvas.innerHTML = "";
  els.treePreview.focus();
}

function resetView() {
  currentRun = null;
  stopRunTimer("0.0s");
  runStartedAt = 0;
  els.runStatus.textContent = "Idle";
  els.runId.textContent = "no run yet";
  els.runLog.innerHTML = "";
  els.artifactStats.textContent = "0 files";
  els.artifactGrid.innerHTML = "";
  els.treePreview.innerHTML = "<p>Run the demo to render the visual tree.</p>";
  els.treeModal.hidden = true;
  els.treeModalCanvas.innerHTML = "";
  els.filePicker.innerHTML = "";
  els.filePreview.textContent = "Generated Markdown will appear here.";
}

function renderRun(result, durationLabel = "") {
  currentRun = result;
  els.runId.textContent = result.runId;
  els.runStatus.textContent = "Complete";
  els.artifactStats.textContent = `${result.stats.vaultFiles} vault files`;
  const firstPersonFile = result.files.find((file) => file.startsWith("output/family-ties-vault/People/") && file.endsWith(".md"));
  const defaultPersonPath = result.packet.defaultPerson
    ? `output/family-ties-vault/People/${result.packet.defaultPerson}.md`
    : firstPersonFile;
  const personPreviewPath = result.files.includes(defaultPersonPath) ? defaultPersonPath : firstPersonFile || "output/family-ties-vault/index.md";

  const logMessages = durationLabel
    ? [...result.log, `Completed in ${durationLabel}`]
    : result.log;

  els.runLog.innerHTML = logMessages.map((message, index) => `
    <li style="--delay:${index * 70}ms">
      <span>${index + 1}</span>
      <p>${escapeHtml(message)}</p>
    </li>
  `).join("");

  const artifacts = [
    ["Obsidian vault", `${result.stats.vaultFiles} Markdown/JSON files`, "output/family-ties-vault/index.md"],
    ["Person notes", `${result.stats.people} linked people`, personPreviewPath],
    ["Cited sources", `${result.stats.sources} source notes`, "input/source-packet.json"],
    ["Relationship graph", `${result.stats.relationships} edges`, "output/family-ties-vault/graph.json"],
    ["Review queue", `${result.reviewQueue.length} unresolved leads`, "output/family-ties-vault/research-log.md"],
    ["Visual tree", "SVG + Mermaid", "output/tree/family-tree.svg"]
  ];

  els.artifactGrid.innerHTML = artifacts.map(([title, copy, path]) => `
    <button class="artifact-card" data-path="${escapeHtml(path)}">
      <strong>${escapeHtml(title)}</strong>
      <span>${escapeHtml(copy)}</span>
    </button>
  `).join("");

  for (const button of els.artifactGrid.querySelectorAll("button")) {
    button.addEventListener("click", () => previewFile(button.dataset.path));
  }

  const previewFiles = result.files.filter((file) => file.endsWith(".md") || file.endsWith(".json"));
  els.filePicker.innerHTML = previewFiles.map((file) => `<option value="${escapeHtml(file)}">${escapeHtml(file)}</option>`).join("");
  els.filePicker.onchange = () => previewFile(els.filePicker.value);
  previewTree();
  previewFile(personPreviewPath);
}

async function previewFile(path) {
  if (!currentRun || !path) return;
  const response = await fetch(`/api/runs/${currentRun.runId}/file?path=${encodeURIComponent(path)}`);
  if (!response.ok) {
    els.filePreview.textContent = `Artifact not found: ${path}`;
    return;
  }
  const text = await response.text();
  if (path.endsWith(".svg")) {
    els.treePreview.innerHTML = path === "output/tree/family-tree.svg" && (currentRun.graph?.nodes?.length || currentRun.graph?.edges?.length)
      ? renderGraphTree(currentRun.graph)
      : text;
  } else {
    els.filePreview.textContent = text;
    els.filePicker.value = path;
  }
}

async function previewTree() {
  if (!currentRun) return;
  if (currentRun.graph?.nodes?.length || currentRun.graph?.edges?.length) {
    els.treePreview.innerHTML = renderGraphTree(currentRun.graph);
    return;
  }
  const response = await fetch(`/api/runs/${currentRun.runId}/file?path=${encodeURIComponent("output/tree/family-tree.svg")}`);
  els.treePreview.innerHTML = await response.text();
}

async function runDemo() {
  els.runDemo.disabled = true;
  startRunTimer();
  els.runStatus.textContent = "Running";
  els.runLog.innerHTML = `
    <li><span>1</span><p>Creating SandboxAgent workspace...</p></li>
    <li><span>2</span><p>Mounting normalized source packet...</p></li>
    <li><span>3</span><p>Waiting for the agent to write vault artifacts...</p></li>
  `;

  try {
    const response = await fetch("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(useCustomPacket
        ? { customPacket: collectCustomPacket() }
        : { packet: els.familyPicker.value })
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: "Run failed" }));
      throw new Error(error.error || "Run failed");
    }
    const duration = finishRunTimer();
    renderRun(await response.json(), duration);
  } catch (error) {
    const duration = finishRunTimer();
    els.runStatus.textContent = "Error";
    els.runLog.innerHTML = `
      <li><span>!</span><p>${escapeHtml(error.message)}</p></li>
      <li><span>t</span><p>Failed after ${escapeHtml(duration)}</p></li>
    `;
  } finally {
    els.runDemo.disabled = false;
  }
}

els.runDemo.addEventListener("click", runDemo);
els.resetDemo.addEventListener("click", resetView);
els.familyPicker.addEventListener("change", async () => {
  renderSelectedFamily();
  resetView();
  await loadSources();
});
els.openPacketBuilder.addEventListener("click", openDrawer);
els.closePacketBuilder.addEventListener("click", closeDrawer);
els.closePacketBuilderFooter.addEventListener("click", closeDrawer);
els.drawerOverlay.addEventListener("click", closeDrawer);
els.useCustomPacket.addEventListener("click", () => {
  setPacketMode(true);
  closeDrawer();
});
els.useCuratedPacket.addEventListener("click", () => setPacketMode(false));
els.customTitle.addEventListener("input", renderCustomPreview);
els.addSource.addEventListener("click", () => {
  addCustomSource();
  renderCustomPreview();
});
els.treePreview.addEventListener("click", openTreeModal);
els.treePreview.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    openTreeModal();
  }
});
els.closeTreeModal.addEventListener("click", closeTreeModal);
els.treeModalBackdrop.addEventListener("click", closeTreeModal);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !els.treeModal.hidden) {
    closeTreeModal();
    return;
  }
  if (event.key === "Escape" && els.packetDrawer.classList.contains("is-open")) {
    closeDrawer();
  }
});

resetView();
loadStatus();
loadDemoFamilies();
addCustomSource({
  title: "Demo Obituary Note",
  type: "obituary",
  date: "1938",
  text: "Elias Hart, 92, is survived by daughters Ada Whitfield and Clara Hart, and grandchildren Martha Reed and Thomas Whitfield."
});
