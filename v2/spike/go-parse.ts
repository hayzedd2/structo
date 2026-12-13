import path from "node:path";
import { fileURLToPath } from "node:url";
import { Language, Parser } from "web-tree-sitter";
import type { Node as SyntaxNode } from "web-tree-sitter";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

const sample = `
package models

type User struct {
  ID        string    \`json:"id"\`
  Email     string    \`json:"email"\`
  Age       *int      \`json:"age,omitempty"\`
  Tags      []string
  Address   Address
  Meta      map[string]string
  Skipped   interface{}
  CreatedAt time.Time
}

type Address struct {
  Street string
  City   string
}
`;

await Parser.init({
  locateFile: () => path.join(root, "node_modules/web-tree-sitter/tree-sitter.wasm"),
});

const Go = await Language.load(
  path.join(root, "src/parsers/go/wasm/tree-sitter-go.wasm"),
);

const parser = new Parser();
parser.setLanguage(Go);
const tree = parser.parse(sample);
if (!tree) throw new Error("parse failed");

function walk(node: SyntaxNode, depth = 0): void {
  if (node.type === "type_declaration" || node.type === "struct_type" || node.type === "field_declaration") {
    console.log(
      `${"  ".repeat(depth)}${node.type}: ${node.text.replace(/\s+/g, " ").slice(0, 100)}`,
    );
  }
  for (let i = 0; i < node.namedChildCount; i++) {
    const child = node.namedChild(i);
    if (child) walk(child, depth + 1);
  }
}

walk(tree.rootNode);
console.log("\nGo tree-sitter WASM OK:", tree.rootNode.toString().split("\n")[0]);
