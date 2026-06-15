# Family Ties

[<img src="https://img.youtube.com/vi/JQcCw2O00vs/0.jpg">](https://youtu.be/JQcCw2O00vs "I used a SandboxAgent to build family trees and LLM knowledge wikis")

Family Ties is a public-launch-style demo for **Sandbox Agents in the OpenAI Agents SDK**.

The app turns a demo-safe family-history source packet into a portable, Obsidian-compatible knowledge vault: linked person pages, cited source notes, places, events, a research log, graph data, and a visual family tree.

## Why sandbox agents

This demo is intentionally about workspace-producing agent work, not a chatbot answer. The OpenAI Sandbox Agents docs recommend sandboxes when the agent needs a workspace with files, commands, packages, generated artifacts, previews, snapshots, or resumable state. Family Ties uses that pattern by giving the agent a scoped source packet and asking it to build a multi-file knowledge vault that another app can inspect later.

The same docs describe a useful boundary between:

- **Harness/control plane:** app orchestration, auth, approvals, audit logs, recovery, and artifact review
- **Sandbox/compute plane:** file reads and writes, commands, package use, preview services, and generated artifacts

Family Ties keeps that boundary visible in the UI. Each run starts a fresh local sandbox session, then exports an inspectable copy under `.family-ties-runs/<run-id>/` with:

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

- Node.js 22 or newer
- An OpenAI API key
- The Agents SDK dependency installed with `npm install`

Environment variables:

- `OPENAI_API_KEY`: required
- `OPENAI_MODEL`: optional, defaults to `gpt-5.5`
- `PORT`: optional, defaults to `3000`

You can put these in a local `.env` file:

```bash
cp .env.example .env
```

Then set `OPENAI_API_KEY` in `.env`. The real `.env` file is ignored by Git.

Install:

```bash
npm install
```

Run:

```bash
npm start
```

For demo prep, `npm run dev` is the same foreground server command with a clearer intent:

```bash
npm run dev
```

Stop the server with `Ctrl+C` in the terminal that is running it. Keeping the demo server in the foreground is intentional: it is the most reliable Windows path and makes setup errors visible during a live walkthrough.

Open:

```text
http://localhost:3000
```

There is no mock or local fallback. The demo runs a real Agents SDK `SandboxAgent`; missing SDK dependencies or a missing API key will appear as setup errors in the app.

## Agents SDK Path

`agents/family-ties-agent.mjs` runs the real Agents SDK `SandboxAgent` flow:

1. Build a `Manifest` with relative workspace paths.
2. Create a `SandboxAgent` with narrow app tools for reading the source packet, writing the vault bundle, rendering the SVG tree, and validating artifacts.
3. Choose a sandbox client such as Unix-local, Docker, or a hosted provider.
4. Run the agent with per-run sandbox configuration.
5. Inspect and export generated artifacts.

The web server normalizes the selected or custom source packet, starts the sandbox agent, and copies the files written in the sandbox workspace into `.family-ties-runs/<run-id>/` for preview.

Curated demo inputs live outside the server:

```text
data/source-packets/
  manifest.json
  whitfield-hart-demo.json
  windsor-lineage-demo.json
  fictional-mob-demo.json
```

## Demo flow

1. Click **Run SandboxAgent**.
2. Use a curated packet, or switch to **Use custom** and create a demo-safe source packet from structured records.
3. The app creates a fresh workspace and materializes the normalized packet as `input/source-packet.json`.
4. The run generates an Obsidian vault with wikilinks and YAML frontmatter.
5. The UI previews the visual tree and a generated Markdown note.
6. The review queue records low-confidence or unsupported claims instead of forcing them into the graph.

## Obsidian output

The vault is designed to be copied into Obsidian as-is:

```text
family-ties-vault/
  People/
    Ada Hart Whitfield.md
    Samuel Whitfield.md
  Sources/
    S-1900-CENSUS.md
  Places/
    Lowell, Massachusetts.md
  Events/
    1893 marriage.md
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
aliases:
  []
sources:
  - "S-1900-CENSUS"
  - "S-1893-MARRIAGE"
---

# Ada Hart Whitfield

## Relationships

- spouse: [[People/Samuel Whitfield|Samuel Whitfield]] (medium)
- parent-child: [[People/Elias Hart|Elias Hart]] (medium)

## Sources

- [[Sources/S-1900-CENSUS|S-1900-CENSUS]]
- [[Sources/S-1893-MARRIAGE|S-1893-MARRIAGE]]
```

Names and extracted event titles vary by source packet and model output. Source-note filenames use stable source IDs.

## Future Q&A layer

The vault is intentionally portable. A separate app could later index the Markdown and `graph.json` to answer questions like:

- "Who connects the Whitfield and Hart lines?"
- "Which relationships need more evidence?"
- "Show every source that mentions Burlington."

For this assignment, Q&A is documented as an extension rather than built into the core demo, keeping the scope focused and stable.

## What is simplified

- The app requires real Agents SDK execution; no mock fallback is included.
- The included source packets are synthetic/demo-safe.
- The custom Source Packet Builder normalizes user-entered records into `input/source-packet.json` before the sandbox run. The SandboxAgent extracts people and relationships from that scoped file, then uses structured tools to write and validate the vault.
- Web research is represented as source notes in the packet; a production version would add a controlled, allowlisted research tool.
- The local demo path uses the real Agents SDK adapter in `agents/family-ties-agent.mjs`.
- Generated files are not zipped by the UI, but they are written to `.family-ties-runs/<run-id>/output/family-ties-vault/`.

## Safety and best practices

- No private family data, private repos, customer data, credentials, or personal records are included.
- Manifest paths are workspace-relative and cannot escape the run workspace.
- Secrets are not placed in prompts, task files, or generated artifacts.
- Generated artifacts remain available for inspection before export.
- Low-confidence or unsupported relationships are kept in the review queue instead of being forced into the graph.

## How Codex helped

Codex helped shape the demo concept, check current Sandbox Agents guidance, pivot from an earlier Realtime sketch, implement the local sandbox-style artifact pipeline, and polish the README/video script. That build process is part of the story: the project teaches developers when sandbox agents are valuable because the output is a durable workspace, not a single response.

## Contributors

- Craig Dennis
- Codex
