const els = {
  setupStatus: document.querySelector("#setupStatus"),
  runStatus: document.querySelector("#runStatus"),
  familyPicker: document.querySelector("#familyPicker"),
  familyDescription: document.querySelector("#familyDescription"),
  packetStats: document.querySelector("#packetStats"),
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
  els.setupStatus.textContent = status.hasApiKey ? "API key present" : "Local demo mode";
}

async function loadSources() {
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
  els.packetStats.textContent = `${family.people} people`;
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

  els.runLog.innerHTML = result.log.map((message, index) => `
    <li style="--delay:${index * 70}ms">
      <span>${index + 1}</span>
      <p>${escapeHtml(message)}</p>
    </li>
  `).join("");

  const artifacts = [
    ["Obsidian vault", `${result.stats.vaultFiles} Markdown/JSON files`, "output/family-ties-vault/index.md"],
    ["Person notes", `${result.stats.people} linked people`, `output/family-ties-vault/People/${result.packet.defaultPerson}.md`],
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
  previewFile(`output/family-ties-vault/People/${result.packet.defaultPerson}.md`);
}

async function previewFile(path) {
  if (!currentRun || !path) return;
  const response = await fetch(`/api/runs/${currentRun.runId}/file?path=${encodeURIComponent(path)}`);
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
    <li><span>1</span><p>Creating fresh workspace...</p></li>
    <li><span>2</span><p>Mounting source packet...</p></li>
    <li><span>3</span><p>Generating vault artifacts...</p></li>
  `;

  try {
    const response = await fetch("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ packet: els.familyPicker.value })
    });
    if (!response.ok) throw new Error("Run failed");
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

resetView();
loadStatus();
loadDemoFamilies();
