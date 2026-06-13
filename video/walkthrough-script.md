# Family Ties 90-second walkthrough script

**0:00-0:10**  
This is Family Ties. The outcome is a portable Obsidian vault generated from a demo-safe family-history source packet.

**0:10-0:25**  
I can use a curated packet or switch to a custom source packet. The educational point is that loose user input is normalized first, then stored as `input/source-packet.json`. When I click Run SandboxAgent, the app creates a fresh Agents SDK sandbox workspace with a manifest, scoped input files, task instructions, output directories, and an audit log.

**0:25-0:45**  
The run writes linked Markdown notes for people, sources, places, and events. It also creates graph data, a Mermaid family tree note, and an SVG preview. The artifact is not a chat transcript; it is a knowledge workspace another app can inspect.

**0:45-1:00**  
Here is an Obsidian-compatible person page. It has YAML frontmatter, wikilinks, citations back to source notes, and confidence labels. Low-confidence leads such as Jonah Whitfield and Ruth Bell are marked for review instead of being treated as certain.

**1:00-1:15**  
The demo is intentionally safe and stable. The source packet is synthetic, no credentials are written into prompts or artifacts, and all generated files stay inside the sandbox-style run folder until reviewed.

**1:15-1:30**  
Codex helped plan the demo, verify Sandbox Agent best practices, implement the agent run path, and polish the UX. The extension path is clear: index the generated vault from a separate Q&A app so another product can ask questions over the family knowledge base.
