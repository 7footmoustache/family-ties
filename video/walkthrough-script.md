# Family Ties 90-second walkthrough script

**0:00-0:10**  
This is Family Ties. The outcome is a portable Obsidian vault generated from a demo-safe family-history source packet.

**0:10-0:25**  
I can optionally paste demo-safe raw notes, then click Run sandbox demo. The app creates a fresh workspace with a manifest, scoped input files, task instructions, output directories, and an audit log. That mirrors the Sandbox Agents pattern: the harness controls the run, while the sandbox owns file work and generated artifacts.

**0:25-0:45**  
The run writes linked Markdown notes for people, sources, places, and events. It also creates graph data, a Mermaid family tree note, and an SVG preview. The artifact is not a chat transcript; it is a knowledge workspace another app can inspect.

**0:45-1:00**  
Here is an Obsidian-compatible person page. It has YAML frontmatter, wikilinks, citations back to source notes, and confidence labels. Low-confidence leads such as Jonah Whitfield and Ruth Bell are marked for review instead of being treated as certain.

**1:00-1:15**  
The demo is intentionally safe and stable. The source packet is synthetic, no credentials are written into prompts or artifacts, and all generated files stay inside the sandbox-style run folder until reviewed.

**1:15-1:30**  
Codex helped plan the demo, verify Sandbox Agent best practices, implement the artifact pipeline, and polish the UX. The extension path is clear: replace the local runner with a real Agents SDK SandboxAgent, then index the vault from a separate Q&A app.
