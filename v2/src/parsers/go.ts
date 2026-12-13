import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Language, Parser } from "web-tree-sitter";
import type { Node as SyntaxNode } from "web-tree-sitter";
import type { ParsedProgram, PrimitiveKind } from "../ir.js";
import { StructoError, fieldIssue } from "../errors.js";
import type { RawField, RawProgram, RawType } from "./resolve.js";
import { resolveRawProgram } from "./resolve.js";

let parserPromise: Promise<Parser> | undefined;

function getParser(): Promise<Parser> {
  parserPromise ??= (async () => {
    const runtimeWasm = resolveRuntimeWasm();
    const goWasm = resolveGoWasm();

    await Parser.init({ locateFile: () => runtimeWasm });
    const language = await Language.load(goWasm);
    const parser = new Parser();
    parser.setLanguage(language);
    return parser;
  })();
  return parserPromise;
}

function resolveRuntimeWasm(): string {
  const fromEnv = process.env.STRUCTO_TREE_SITTER_WASM;
  if (fromEnv) return fromEnv;

  // Both layouts put `web-tree-sitter` in a sibling `node_modules`: the app
  // root when bundled by Next (`cwd`), and `v2/node_modules` when the core is
  // run directly from this repo (`src/parsers` or `dist/parsers`).
  const candidates = [
    path.join(process.cwd(), "node_modules/web-tree-sitter/tree-sitter.wasm"),
    moduleRelative("../../node_modules/web-tree-sitter/tree-sitter.wasm"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0]!;
}

function moduleRelative(relative: string): string {
  try {
    return fileURLToPath(new URL(relative, import.meta.url));
  } catch {
    return path.join(process.cwd(), relative);
  }
}

function resolveGoWasm(): string {
  const fromEnv = process.env.STRUCTO_GO_WASM;
  if (fromEnv) return fromEnv;

  const candidates: string[] = [
    path.join(process.cwd(), "lib/structo/parsers/go/wasm/tree-sitter-go.wasm"),
    path.join(process.cwd(), "src/parsers/go/wasm/tree-sitter-go.wasm"),
  ];
  try {
    const url = new URL("./go/wasm/tree-sitter-go.wasm", import.meta.url);
    if (url.protocol === "file:") candidates.push(fileURLToPath(url));
  } catch {
    // `import.meta.url` may not be a file URL in some bundled runtimes.
  }
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0]!;
}

export async function parseGo(source: string): Promise<ParsedProgram> {
  const parser = await getParser();
  const tree = parser.parse(source);
  if (!tree) {
    throw new StructoError("could not parse Go source", {
      code: "invalid_format",
    });
  }

  const declarations = new Map<string, RawType>();
  let rootName: string | undefined;

  try {
    for (const statement of namedChildren(tree.rootNode)) {
      if (statement.type !== "type_declaration") continue;
      for (const spec of namedChildren(statement)) {
        if (spec.type === "type_spec") {
          const nameNode = spec.childForFieldName("name");
          const typeNode = spec.childForFieldName("type");
          if (!nameNode || !typeNode) continue;
          const name = nameNode.text;

          if (typeNode.type === "struct_type") {
            const object = parseStruct(typeNode, name);
            declarations.set(name, object);
            rootName ??= name;
          } else {
            declarations.set(name, convertType(typeNode, name));
          }
          continue;
        }

        if (spec.type === "type_alias") {
          const children = namedChildren(spec);
          const nameNode = children.find((child) => child.type === "type_identifier");
          const typeNode = children[children.length - 1];
          if (!nameNode || !typeNode || typeNode === nameNode) continue;
          const name = nameNode.text;
          if (typeNode.type === "struct_type") {
            const object = parseStruct(typeNode, name);
            declarations.set(name, object);
            rootName ??= name;
          } else {
            declarations.set(name, convertType(typeNode, name));
          }
        }
      }
    }
  } finally {
    tree.delete();
  }

  if (rootName === undefined) {
    throw new StructoError(
      "invalid format: expected a Go struct declaration",
      {
        code: "invalid_format",
        fields: [fieldIssue("interface", "no struct declaration found")],
      },
    );
  }

  return resolveRawProgram({
    language: "go",
    rootName,
    declarations,
  } satisfies RawProgram);
}

function namedChildren(node: SyntaxNode): SyntaxNode[] {
  return node.namedChildren.filter((child): child is SyntaxNode => child !== null);
}

function parseStruct(node: SyntaxNode, name?: string): RawType {
  const list = namedChildren(node).find(
    (child) => child.type === "field_declaration_list",
  );
  const fields: RawField[] = [];
  if (list) {
    let index = 0;
    for (const child of namedChildren(list)) {
      if (child.type !== "field_declaration") continue;
      const parsed = parseField(child, index);
      for (const field of parsed) {
        fields.push({ ...field, index });
        index++;
      }
    }
  }
  return { kind: "object", ...(name === undefined ? {} : { name }), fields };
}

function parseField(node: SyntaxNode, index: number): RawField[] {
  const typeNode = node.childForFieldName("type");
  if (!typeNode) return [];

  const nameNodes = node
    .childrenForFieldName("name")
    .filter((child): child is SyntaxNode => child !== null);
  const tagNode = node.childForFieldName("tag");
  const tag = parseJsonTag(tagNode?.text);
  if (tag === "-" || tag?.startsWith("-,")) return [];

  const tags = splitTag(tag);
  const isPointer = typeNode.type === "pointer_type";
  const embedded = nameNodes.length === 0;

  if (embedded && tags.name === undefined) {
    // Untagged embedded structs promote their fields into the parent object.
    const name = embeddedName(typeNode);
    const type = convertFieldType(typeNode, name);
    return [
      {
        name,
        outputName: name,
        type,
        optional: false,
        nullable: false,
        index,
        embedded: true,
      },
    ];
  }

  const sourceNames =
    nameNodes.length > 0 ? nameNodes.map((child) => child.text) : [embeddedName(typeNode)];
  const type = convertFieldType(typeNode, sourceNames[0] ?? "field");

  return sourceNames.map((sourceName, offset) => ({
    name: sourceName,
    outputName:
      tags.name !== undefined && sourceNames.length === 1 ? tags.name : sourceName,
    type,
    optional: isPointer || tags.omitempty,
    nullable: false,
    index: index + offset,
  }));
}

function convertFieldType(node: SyntaxNode, fieldName: string): RawType {
  if (node.type === "pointer_type") {
    return convertFieldType(unwrapPointer(node), fieldName);
  }
  return convertType(node, fieldName);
}

function unwrapPointer(node: SyntaxNode): SyntaxNode {
  let current = node;
  while (current.type === "pointer_type") {
    const inner = current.namedChildren[0];
    if (!inner) return current;
    current = inner;
  }
  return current;
}

function embeddedName(node: SyntaxNode): string {
  const inner = node.type === "pointer_type" ? unwrapPointer(node) : node;
  const last = inner.text.split(".").pop() ?? inner.text;
  return last;
}

function convertType(node: SyntaxNode, fieldName: string): RawType {
  switch (node.type) {
    case "type_identifier":
      return namedType(node.text);
    case "qualified_type":
      return qualifiedType(node.text);
    case "pointer_type":
      return convertType(unwrapPointer(node), fieldName);
    case "slice_type": {
      const item = node.childForFieldName("element") ?? node.namedChildren[0];
      return {
        kind: "array",
        item: item ? convertType(item, fieldName) : { kind: "any" },
      };
    }
    case "array_type": {
      const item = node.childForFieldName("element") ?? node.namedChildren[0];
      return {
        kind: "array",
        item: item ? convertType(item, fieldName) : { kind: "any" },
      };
    }
    case "map_type": {
      const value = node.childForFieldName("value") ?? node.namedChildren[1];
      return {
        kind: "record",
        value: value ? convertType(value, fieldName) : { kind: "any" },
      };
    }
    case "struct_type":
      return parseStruct(node);
    case "interface_type":
      return { kind: "any" };
    case "parenthesized_type": {
      const inner = node.namedChildren[0];
      return inner ? convertType(inner, fieldName) : { kind: "any" };
    }
    default:
      throw unsupported(node, fieldName);
  }
}

function namedType(name: string): RawType {
  switch (name) {
    case "string":
      return { kind: "string" };
    case "bool":
      return { kind: "boolean" };
    case "int":
    case "int8":
    case "int16":
    case "int32":
    case "int64":
    case "uint":
    case "uint8":
    case "uint16":
    case "uint32":
    case "uint64":
    case "uintptr":
    case "byte":
    case "rune":
      return { kind: "integer" };
    case "float32":
    case "float64":
      return { kind: "number" };
    case "complex64":
    case "complex128":
      return { kind: "number" };
    case "any":
      return { kind: "any" };
    case "error":
      return { kind: "string" };
    default:
      return { kind: "ref", name };
  }
}

function qualifiedType(name: string): RawType {
  switch (name) {
    case "time.Time":
      return { kind: "date" };
    case "time.Duration":
      return { kind: "integer" };
    case "uuid.UUID":
    case "uuid.NullUUID":
      return { kind: "string" };
    case "json.RawMessage":
      return { kind: "any" };
    case "sql.NullString":
      return { kind: "string" };
    case "sql.NullInt64":
      return { kind: "integer" };
    case "sql.NullFloat64":
      return { kind: "number" };
    case "sql.NullBool":
      return { kind: "boolean" };
    case "sql.NullTime":
      return { kind: "date" };
    default:
      return { kind: "ref", name };
  }
}

interface ParsedTag {
  name?: string;
  omitempty: boolean;
}

function parseJsonTag(tagText: string | undefined): string | undefined {
  if (!tagText) return undefined;
  const match = /json:"([^"]*)"/.exec(tagText);
  if (!match) return undefined;
  return match[1];
}

function splitTag(tag: string | undefined): ParsedTag {
  if (!tag || tag === "-") return { omitempty: false };
  const [name, ...options] = tag.split(",");
  const parsed: ParsedTag = {
    omitempty: options.includes("omitempty"),
  };
  if (name && name !== "-") parsed.name = name;
  return parsed;
}

function unsupported(node: SyntaxNode, fieldName: string): StructoError {
  const text = node.text.replace(/\s+/g, " ").slice(0, 60);
  return new StructoError(`unsupported Go type "${text}"`, {
    code: "unsupported_type",
    fields: [fieldIssue(fieldName, `unsupported type "${text}"`)],
  });
}
