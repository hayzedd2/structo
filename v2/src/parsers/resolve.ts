import type {
  Field,
  LiteralValue,
  ObjectType,
  ParsedProgram,
  PrimitiveKind,
  TypeRef,
} from "../ir.js";
import { unionOf } from "../ir.js";
import { StructoError, fieldIssue } from "../errors.js";
import type { Language } from "../contract.js";

export type RawType =
  | { kind: PrimitiveKind }
  | { kind: "literal"; value: LiteralValue }
  | { kind: "array"; item: RawType }
  | {
      kind: "object";
      name?: string;
      fields: RawField[];
      extends?: string[];
    }
  | { kind: "record"; value: RawType }
  | { kind: "enum"; values: LiteralValue[] }
  | { kind: "union"; variants: RawType[] }
  | { kind: "nullable"; inner: RawType }
  | { kind: "null" }
  | { kind: "undefined" }
  | { kind: "ref"; name: string }
  | { kind: "intersection"; variants: RawType[] };

export interface RawField {
  name: string;
  outputName: string;
  type: RawType;
  optional: boolean;
  nullable: boolean;
  index: number;
  /** Go embedding: fields are promoted into the parent object. */
  embedded?: boolean;
}

export interface RawProgram {
  language: Language;
  rootName: string;
  declarations: Map<string, RawType>;
}

interface ResolvedFieldInfo {
  type: TypeRef;
  nullable: boolean;
  optional: boolean;
}

/**
 * Resolves named declarations, references, intersections and Go embedding into
 * a connected TypeRef graph. Recursive types become cyclic references, which
 * the generator bounds with a depth limit.
 */
export function resolveRawProgram(raw: RawProgram): ParsedProgram {
  const objects = new Map<string, ObjectType>();
  const aliases = new Map<string, TypeRef>();
  const filled = new Set<string>();
  const filling = new Set<string>();
  const resolvingAliases = new Set<string>();

  const getObject = (name: string): ObjectType | null => {
    const declaration = raw.declarations.get(name);
    if (!declaration) return null;
    if (declaration.kind === "object") return fillObject(name, declaration);
    const resolved = resolveType({ kind: "ref", name });
    return resolved.kind === "object" ? resolved : null;
  };

  const fillObject = (
    name: string,
    declaration: Extract<RawType, { kind: "object" }>,
  ): ObjectType => {
    let placeholder = objects.get(name);
    if (!placeholder) {
      placeholder = { kind: "object", name, fields: [] };
      objects.set(name, placeholder);
    }
    if (filled.has(name) || filling.has(name)) return placeholder;

    filling.add(name);
    const inherited = (declaration.extends ?? []).flatMap(
      (base) => getObject(base)?.fields ?? [],
    );
    const own = resolveFields(declaration.fields);
    placeholder.fields = mergeFields([...inherited, ...own]);
    filled.add(name);
    filling.delete(name);
    return placeholder;
  };

  const resolveFields = (fields: RawField[]): Field[] => {
    const out: Field[] = [];
    for (const rawField of fields) {
      if (rawField.embedded) {
        const resolved = resolveType(rawField.type);
        if (resolved.kind === "object") {
          out.push(...resolved.fields);
          continue;
        }
      }
      const info = resolveFieldInfo(rawField.type);
      out.push({
        name: rawField.name,
        outputName: rawField.outputName,
        type: info.type,
        optional: rawField.optional || info.optional,
        nullable: rawField.nullable || info.nullable,
        index: rawField.index,
      });
    }
    return mergeFields(out);
  };

  const resolveFieldInfo = (rawType: RawType): ResolvedFieldInfo => {
    if (rawType.kind === "union") {
      const flat = flattenUnion(rawType);
      const nullable = flat.some((variant) => variant.kind === "null");
      const optional = flat.some((variant) => variant.kind === "undefined");
      const rest = flat.filter(
        (variant) => variant.kind !== "null" && variant.kind !== "undefined",
      );
      const type =
        rest.length === 0 ? ({ kind: "any" } satisfies TypeRef) : unionOf(rest.map(resolveType));
      return { type, nullable, optional };
    }
    const type = resolveType(rawType);
    if (type.kind === "nullable") {
      return { type: type.inner, nullable: true, optional: false };
    }
    return { type, nullable: false, optional: false };
  };

  const resolveType = (rawType: RawType): TypeRef => {
    switch (rawType.kind) {
      case "object": {
        if (rawType.name && raw.declarations.has(rawType.name)) {
          return fillObject(rawType.name, rawType);
        }
        return {
          kind: "object",
          fields: mergeFields(resolveFields(rawType.fields)),
        };
      }
      case "array":
        return { kind: "array", item: resolveType(rawType.item) };
      case "record":
        return { kind: "record", value: resolveType(rawType.value) };
      case "union": {
        const flat = flattenUnion(rawType);
        const hasNullish = flat.some(
          (variant) => variant.kind === "null" || variant.kind === "undefined",
        );
        const rest = flat.filter(
          (variant) => variant.kind !== "null" && variant.kind !== "undefined",
        );
        const core =
          rest.length === 0
            ? ({ kind: "any" } satisfies TypeRef)
            : unionOf(rest.map(resolveType));
        return hasNullish ? { kind: "nullable", inner: core } : core;
      }
      case "nullable": {
        const inner = resolveType(rawType.inner);
        return inner.kind === "nullable" ? inner : { kind: "nullable", inner };
      }
      case "intersection":
        return mergeResolved(rawType.variants.map(resolveType));
      case "ref": {
        const placeholder = objects.get(rawType.name);
        if (placeholder) {
          const declaration = raw.declarations.get(rawType.name);
          if (declaration?.kind === "object") {
            fillObject(rawType.name, declaration);
          }
          return placeholder;
        }
        const cached = aliases.get(rawType.name);
        if (cached) return cached;

        const declaration = raw.declarations.get(rawType.name);
        if (!declaration) {
          throw new StructoError(`unknown type "${rawType.name}"`, {
            code: "unknown_type",
            fields: [fieldIssue(rawType.name, "unknown type")],
          });
        }
        if (resolvingAliases.has(rawType.name)) {
          return { kind: "any" };
        }
        resolvingAliases.add(rawType.name);
        const resolved = resolveType(declaration);
        resolvingAliases.delete(rawType.name);
        aliases.set(rawType.name, resolved);
        return resolved;
      }
      case "literal":
      case "enum":
      case "null":
      case "undefined":
        return rawType;
      default:
        return rawType;
    }
  };

  const root = resolveType({ kind: "ref", name: raw.rootName });
  if (root.kind !== "object") {
    throw new StructoError(
      `root type "${raw.rootName}" must resolve to an object`,
      {
        code: "invalid_root",
        fields: [fieldIssue(raw.rootName, "root type must be an object")],
      },
    );
  }
  if (root.fields.length === 0) {
    throw new StructoError("no valid fields found in interface or type", {
      code: "no_fields",
    });
  }

  return { language: raw.language, rootName: raw.rootName, root };
}

function flattenUnion(type: RawType): RawType[] {
  if (type.kind !== "union") return [type];
  return type.variants.flatMap(flattenUnion);
}

function mergeResolved(types: TypeRef[]): TypeRef {
  if (types.length === 0) return { kind: "any" };
  if (types.length === 1) return types[0]!;
  if (types.every((type) => type.kind === "object")) {
    const fields = mergeFields(types.flatMap((type) => type.fields));
    return { kind: "object", fields };
  }
  return { kind: "any" };
}

export function mergeFields(fields: Field[]): Field[] {
  const positions = new Map<string, number>();
  const out: Field[] = [];
  for (const field of fields) {
    const existing = positions.get(field.outputName);
    if (existing === undefined) {
      positions.set(field.outputName, out.length);
      out.push(field);
    } else {
      out[existing] = { ...field, index: out[existing]!.index };
    }
  }
  return out.map((field, index) => ({ ...field, index }));
}
