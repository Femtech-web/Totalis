import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Marked, type Tokens } from "marked";
import { codeBlock, escapeHtml } from "./code";

export interface RenderedDoc {
  html: string;
  sections: { id: string; title: string }[];
}

const slugOf = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Renders one of our own Markdown pages at build time. A code fence is written "```ts Label". */
export async function renderDoc(slug: string): Promise<RenderedDoc> {
  const file = join(process.cwd(), "content/docs", `${slug || "introduction"}.md`);
  const sections: RenderedDoc["sections"] = [];
  const blocks = new Map<Tokens.Generic, string>();
  const marked = new Marked({
    async: true,
    walkTokens: async (token) => {
      if (token.type !== "code") return;
      const [language = "", ...label] = ((token.lang as string | undefined) ?? "").split(" ");
      blocks.set(token, await codeBlock(token.text as string, language, label.join(" ")));
    },
    renderer: {
      code: (token) => blocks.get(token)!,
      heading({ tokens, depth, text }) {
        const id = slugOf(text);
        if (depth === 2) sections.push({ id, title: text.replace(/`/g, "") });
        return `<h${depth} id="${id}"><a href="#${id}">${this.parser.parseInline(tokens)}</a></h${depth}>`;
      },
      table(token) {
        const cells = (row: Tokens.TableCell[], tag: string) =>
          `<tr>${row.map((cell) => `<${tag}>${this.parser.parseInline(cell.tokens)}</${tag}>`).join("")}</tr>`;
        const name = escapeHtml(token.header.map(({ text }) => text).join(", "));
        return `<div class="doc-table" role="region" tabindex="0" aria-label="Table: ${name}"><table><thead>${cells(token.header, "th")}</thead><tbody>${token.rows.map((row) => cells(row, "td")).join("")}</tbody></table></div>`;
      },
    },
  });
  return { html: await marked.parse(await readFile(file, "utf8")), sections };
}
