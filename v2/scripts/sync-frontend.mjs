import { cp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dest =
  process.argv[2] ?? path.resolve(root, "../../structo-app/lib/structo");

await rm(dest, { recursive: true, force: true });
await cp(path.join(root, "src"), dest, { recursive: true });
await rm(path.join(dest, "dev"), { recursive: true, force: true });

// The frontend uses Next's bundler, which resolves extensionless specifiers.
// The core itself uses NodeNext-style `.js` imports so it can run directly in Node.
async function stripJsExtensions(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await stripJsExtensions(full);
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      const source = await readFile(full, "utf8");
      const rewritten = source.replace(
        /(from\s+["'](?:\.{1,2}\/[^"']+))\.js(["'])/g,
        "$1$2",
      );
      if (rewritten !== source) await writeFile(full, rewritten);
    }
  }
}

await stripJsExtensions(dest);
await writeFile(
  path.join(dest, "SYNCED.md"),
  [
    "# Generated copy",
    "",
    "This directory is synced from `structo/v2/src` in the backend repository",
    "by `v2/scripts/sync-frontend.mjs`.",
    "",
    "Do not edit these files directly. Edit the backend `v2` source and run,",
    "from the backend repository:",
    "",
    "```bash",
    "cd v2 && npm run sync:frontend",
    "```",
    "",
  ].join("\n"),
);

console.log(`Synced ${path.join(root, "src")} -> ${dest}`);
