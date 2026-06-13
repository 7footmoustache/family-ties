// Reference adapter for the production Agents SDK path.
// The local demo runner in server.js keeps the take-home stable without credentials.

import { run } from "@openai/agents";
import {
  Manifest,
  SandboxAgent,
  file,
  shell
} from "@openai/agents/sandbox";
import { UnixLocalSandboxClient } from "@openai/agents/sandbox/local";

export async function runFamilyTiesSandboxAgent(sourcePacketJson: string) {
  const manifest = new Manifest({
    entries: {
      "input/source-packet.json": file({ content: sourcePacketJson }),
      "instructions/task.md": file({
        content: [
          "# Family Ties task",
          "",
          "Build an Obsidian-compatible family-history vault.",
          "",
          "- Read input/source-packet.json.",
          "- Write person, source, place, and event notes under output/family-ties-vault.",
          "- Use YAML frontmatter and Obsidian wikilinks.",
          "- Preserve citations back to source notes.",
          "- Mark low-confidence relationships as Needs Review.",
          "- Export output/family-ties-vault/graph.json and output/tree/family-tree.svg."
        ].join("\n")
      }),
      "output/family-ties-vault/.keep": file({ content: "" }),
      "output/tree/.keep": file({ content: "" })
    }
  });

  const agent = new SandboxAgent({
    name: "Family Ties Vault Builder",
    model: process.env.OPENAI_MODEL || "gpt-5.5",
    instructions:
      "You are a careful genealogy research assistant. Use only files in the workspace. " +
      "Do not invent relationships. Create inspectable Markdown artifacts with citations.",
    defaultManifest: manifest,
    capabilities: [shell()]
  });

  return run(
    agent,
    "Create the vault, graph data, SVG tree, and research log. Then summarize the generated files.",
    {
      sandbox: {
        client: new UnixLocalSandboxClient()
      }
    }
  );
}
