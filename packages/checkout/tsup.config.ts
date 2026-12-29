import { copyFile, mkdir } from "node:fs/promises";
import { defineConfig } from "tsup";

const embedTarget = new URL("../../apps/web/public/embed.js", import.meta.url);

export default defineConfig([
  {
    entry: { index: "src/index.ts", browser: "src/browser.ts" },
    format: "esm",
    target: "es2022",
    // Reads our private package as source, so its types are written out instead of imported.
    dts: { compilerOptions: { paths: { "@totalis/core": ["../core/src/index.ts"] } } },
    noExternal: ["@totalis/core"],
    clean: true,
  },
  {
    entry: { embed: "src/embed.ts" },
    format: "iife",
    target: "es2020",
    minify: true,
    outExtension: () => ({ js: ".js" }),
    onSuccess: async () => {
      await mkdir(new URL(".", embedTarget), { recursive: true });
      await copyFile(new URL("./dist/embed.js", import.meta.url), embedTarget);
    },
  },
]);
