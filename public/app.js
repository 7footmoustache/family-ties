const els = {
  setupStatus: document.querySelector("#setupStatus"),
  runStatus: document.querySelector("#runStatus"),
  familyPicker: document.querySelector("#familyPicker"),
  familyDescription: document.querySelector("#familyDescription"),
  packetStats: document.querySelector("#packetStats"),
  useCustomPacket: document.querySelector("#useCustomPacket"),
  customTitle: document.querySelector("#customTitle"),
  customSources: document.querySelector("#customSources"),
  addSource: document.querySelector("#addSource"),
  runDemo: document.querySelector("#runDemo"),
  resetDemo: document.querySelector("#resetDemo"),
  sources: document.querySelector("#sources"),
  runLog: document.querySelector("#runLog"),
  runId: document.querySelector("#runId"),
  artifactStats: document.querySelector("#artifactStats"),
  artifactGrid: document.querySelector("#artifactGrid"),
  treePreview: document.querySelector("#treePreview"),
  filePicker: document.querySelector("#filePicker"),
  filePreview: document.querySelector("#filePreview")
};

let currentRun = null;
let demoFamilies = [];
let useCustomPacket = false;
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
    ? "Custom packet mode writes your normalized records to input/source-packet.json."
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
  els.useCustomPacket.textContent = custom ? "Use curated" : "Use custom";
  els.familyPicker.disabled = custom;
  resetView();
  if (custom) {
    renderCustomPreview();
  } else {
    renderSelectedFamily();
    loadSources();
  }
}

function resetView() {
  currentRun = null;
  els.runStatus.textContent = "Idle";
  els.runId.textContent = "no run yet";
  els.runLog.innerHTML = "";
  els.artifactStats.textContent = "0 files";
  els.artifactGrid.innerHTML = "";
  els.treePreview.innerHTML = "<p>Run the demo to render the visual tree.</p>";
  els.filePicker.innerHTML = "";
  els.filePreview.textContent = "Generated Markdown will appear here.";
}

function renderRun(result) {
  currentRun = result;
  els.runId.textContent = result.runId;
  els.runStatus.textContent = "Complete";
  els.artifactStats.textContent = `${result.stats.vaultFiles} vault files`;
  const firstPersonFile = result.files.find((file) => file.startsWith("output/family-ties-vault/People/") && file.endsWith(".md"));
  const defaultPersonPath = result.packet.defaultPerson
    ? `output/family-ties-vault/People/${result.packet.defaultPerson}.md`
    : firstPersonFile;
  const personPreviewPath = result.files.includes(defaultPersonPath) ? defaultPersonPath : firstPersonFile || "output/family-ties-vault/index.md";

  els.runLog.innerHTML = result.log.map((message, index) => `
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
    els.treePreview.innerHTML = text;
  } else {
    els.filePreview.textContent = text;
    els.filePicker.value = path;
  }
}

async function previewTree() {
  if (!currentRun) return;
  const response = await fetch(`/api/runs/${currentRun.runId}/file?path=${encodeURIComponent("output/tree/family-tree.svg")}`);
  els.treePreview.innerHTML = await response.text();
}

async function runDemo() {
  els.runDemo.disabled = true;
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
    renderRun(await response.json());
  } catch (error) {
    els.runStatus.textContent = "Error";
    els.runLog.innerHTML = `<li><span>!</span><p>${escapeHtml(error.message)}</p></li>`;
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
els.useCustomPacket.addEventListener("click", () => setPacketMode(!useCustomPacket));
els.customTitle.addEventListener("input", renderCustomPreview);
els.addSource.addEventListener("click", () => {
  addCustomSource();
  renderCustomPreview();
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
