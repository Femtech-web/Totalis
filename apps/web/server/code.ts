import "server-only";
import { createCssVariablesTheme, createHighlighter, type Highlighter } from "shiki";

/** Colours come from `--code-*` in globals.css, so both themes share one rendering. */
const theme = createCssVariablesTheme({ name: "totalis", variablePrefix: "--code-" });
const LANGUAGES = ["ts", "tsx", "bash", "json", "html", "http", "sql", "python"];

let highlighter: Promise<Highlighter> | undefined;

export const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A labelled, highlighted block with a copy button. `CopyCode` makes the button work. */
export async function codeBlock(source: string, language: string, label: string): Promise<string> {
  highlighter ??= createHighlighter({ themes: [theme], langs: LANGUAGES });
  const lang = LANGUAGES.includes(language) ? language : "text";
  const code = (await highlighter)
    .codeToHtml(source.trimEnd(), { lang, theme: "totalis" })
    .replace(/ style="background-color:[^"]*"/, "");
  return `<figure class="code"><figcaption><span>${escapeHtml(label)}</span><button type="button" data-copy aria-label="Copy: ${escapeHtml(label)}">Copy</button></figcaption>${code}</figure>`;
}
