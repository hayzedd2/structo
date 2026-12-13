export type PrimitiveKind =
  | "string"
  | "number"
  | "integer"
  | "boolean"
  | "date"
  | "any";

export type LiteralValue = string | number | boolean;

export type TypeRef =
  | { kind: PrimitiveKind }
  | { kind: "literal"; value: LiteralValue }
  | { kind: "array"; item: TypeRef }
  | { kind: "object"; name?: string; fields: Field[] }
  | { kind: "record"; value: TypeRef }
  | { kind: "enum"; values: LiteralValue[] }
  | { kind: "union"; variants: TypeRef[] }
  | { kind: "nullable"; inner: TypeRef }
  | { kind: "null" }
  | { kind: "undefined" }
  | { kind: "ref"; name: string };

export interface Field {
  /** Name as written in the source (identifier or quoted key). */
  name: string;
  /** Key used in generated JSON. Honours Go `json` tags. */
  outputName: string;
  type: TypeRef;
  /** `foo?`, `*T`, or `json:",omitempty"`. */
  optional: boolean;
  /** `T | null`. */
  nullable: boolean;
  /** Declaration order within the parent object. */
  index: number;
}

export interface ObjectType {
  kind: "object";
  name?: string;
  fields: Field[];
}

export interface ParsedProgram {
  language: "typescript" | "go";
  rootName: string;
  root: ObjectType;
}

export function isObject(type: TypeRef): type is ObjectType {
  return type.kind === "object";
}

export function isPrimitive(type: TypeRef): boolean {
  switch (type.kind) {
    case "string":
    case "number":
    case "integer":
    case "boolean":
    case "date":
    case "any":
    case "literal":
    case "enum":
      return true;
    default:
      return false;
  }
}

export function unionOf(variants: TypeRef[]): TypeRef {
  const flat: TypeRef[] = [];
  for (const variant of variants) {
    if (variant.kind === "union") {
      flat.push(...variant.variants);
    } else {
      flat.push(variant);
    }
  }
  const unique = dedupeTypes(flat);
  if (unique.length === 0) return { kind: "any" };
  if (unique.length === 1) return unique[0]!;
  if (unique.every((v) => v.kind === "literal" || v.kind === "enum")) {
    const values = unique.flatMap((v) =>
      v.kind === "literal" ? [v.value] : v.kind === "enum" ? v.values : [],
    );
    return { kind: "enum", values: dedupeValues(values) };
  }
  return { kind: "union", variants: unique };
}

function dedupeTypes(types: TypeRef[]): TypeRef[] {
  const seen = new Set<string>();
  const out: TypeRef[] = [];
  for (const type of types) {
    const key = typeKey(type);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(type);
    }
  }
  return out;
}

function dedupeValues(values: LiteralValue[]): LiteralValue[] {
  const seen = new Set<string>();
  const out: LiteralValue[] = [];
  for (const value of values) {
    const key = `${typeof value}:${String(value)}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(value);
    }
  }
  return out;
}

function typeKey(type: TypeRef): string {
  switch (type.kind) {
    case "object":
      return `object:${type.name ?? ""}`;
    case "ref":
      return `ref:${type.name}`;
    case "literal":
      return `literal:${typeof type.value}:${String(type.value)}`;
    case "enum":
      return `enum:${type.values.map((v) => `${typeof v}:${String(v)}`).join("|")}`;
    case "union":
      return `union:${type.variants.map(typeKey).join("|")}`;
    case "array":
      return `array:${typeKey(type.item)}`;
    case "record":
      return `record:${typeKey(type.value)}`;
    case "nullable":
      return `nullable:${typeKey(type.inner)}`;
    default:
      return type.kind;
  }
}
