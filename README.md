# Family Ties

Family Ties is a public-launch-style demo for **Sandbox Agents in the OpenAI Agents SDK**.

The app turns a demo-safe family-history source packet into a portable, Obsidian-compatible knowledge vault: linked person pages, cited source notes, places, events, a research log, graph data, and a visual family tree.

## Why sandbox agents

This demo is intentionally about workspace-producing agent work, not a chatbot answer. The OpenAI Sandbox Agents docs recommend sandboxes when the agent needs a workspace with files, commands, packages, generated artifacts, previews, snapshots, or resumable state. Family Ties uses that pattern by giving the agent a scoped source packet and asking it to build a multi-file knowledge vault that another app can inspect later.

The same docs describe a useful boundary between:

- **Harness/control plane:** app orchestration, auth, approvals, audit logs, recovery, and artifact review
- **Sandbox/compute plane:** file reads and writes, commands, package use, preview services, and generated artifacts

Family Ties keeps that boundary visible in the UI. The local demo runner creates a fresh sandbox-style workspace under `.family-ties-runs/` with:

```text
manifest.json
input/source-packet.json
instructions/task.md
output/family-ties-vault/
output/tree/family-tree.svg
audit-log.json
```

## Setup

Requirements:

- Node.js 20 or newer

Run:

```bash
npm start
```

Open:

```text
http://localhost:3000
```

No API key is required for the stable demo path. The local runner creates the same workspace contract and artifacts every time, which keeps the take-home easy to review and record.

## Optional Agents SDK path

`agents/family-ties-sandbox-agent.ts` shows how this demo maps to the real Agents SDK `SandboxAgent` flow:

1. Build a `Manifest` with relative workspace paths.
2. Create a `SandboxAgent` with file/shell capabilities.
3. Choose a sandbox client such as Unix-local, Docker, or a hosted provider.
4. Run the agent with per-run sandbox configuration.
5. Inspect and export generated artifacts.

That file is included as integration reference because the take-home prototype is optimized for a reliable 90-second recording. A production version would replace the deterministic local generator in `server.js` with the Agents SDK run while keeping the same UI and output contract.

## Demo flow

1. Click **Run sandbox demo**.
2. Optionally paste demo-safe raw notes, excerpts, or transcribed records.
3. The app creates a fresh workspace and materializes a demo-safe source packet.
3. The run generates an Obsidian vault with wikilinks and YAML frontmatter.
4. The UI previews the visual tree and a generated Markdown note.
5. The review queue flags low-confidence people instead of pretending the evidence is certain.

## Obsidian output

The vault is designed to be copied into Obsidian as-is:

```text
family-ties-vault/
  People/
    Ada Hart Whitfield.md
    Samuel Whitfield.md
  Sources/
    1900 Census Extract - Lowell, Massachusetts.md
  Places/
    Lowell Massachusetts.md
  Events/
    1893 Marriage of Samuel Whitfield and Ada Hart.md
  index.md
  family-tree.md
  graph.json
  research-log.md
```

Person notes include frontmatter and links:

```md
---
type: person
name: "Ada Hart Whitfield"
parents:
  - "Elias Hart"
  - "Nora Vale Hart"
sources:
  - "S-1893-MARRIAGE"
---

# Ada Hart Whitfield

- Parent: [[People/Elias Hart|Elias Hart]]
- Spouse: [[People/Samuel Whitfield|Samuel Whitfield]]
```

## Future Q&A layer

The vault is intentionally portable. A separate app could later index the Markdown and `graph.json` to answer questions like:

- "Who connects the Whitfield and Hart lines?"
- "Which relationships need more evidence?"
- "Show every source that mentions Burlington."

For this assignment, Q&A is documented as an extension rather than built into the core demo, keeping the scope focused and stable.

## What is mocked or simplified

- The default runner is deterministic and local so reviewers can run the demo without credentials.
- The included source packet is synthetic and demo-safe.
- Optional raw text intake is mounted into `input/raw-notes.txt` and preserved as `Sources/Pasted Raw Notes.md`; the local runner queues it for extraction, while the real Sandbox Agent path would structure it.
- Web research is represented as source notes in the packet; a production version would add a controlled, allowlisted research tool.
- The real Agents SDK adapter is included as reference but not required for the local demo path.
- Generated files are not zipped by the UI, but they are written to `.family-ties-runs/<run-id>/output/family-ties-vault/`.

## Safety and best practices

- No private family data, private repos, customer data, credentials, or personal records are included.
- Manifest paths are workspace-relative and cannot escape the run workspace.
- Secrets are not placed in prompts, task files, or generated artifacts.
- Generated artifacts remain available for inspection before export.
- Low-confidence relationships are marked as `Needs Review`.

## How Codex helped

Codex helped shape the demo concept, check current Sandbox Agents guidance, pivot from an earlier Realtime sketch, implement the local sandbox-style artifact pipeline, and polish the README/video script. That build process is part of the story: the project teaches developers when sandbox agents are valuable because the output is a durable workspace, not a single response.

## Contributors

- Craig Dennis
- Codex
