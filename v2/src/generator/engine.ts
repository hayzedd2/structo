import type {
  Field,
  ObjectType,
  ParsedProgram,
  PrimitiveKind,
  TypeRef,
} from "../ir.js";
import type { GenerateOptions } from "../contract.js";
import { sentence, dateISO } from "./primitives.js";
import { createRng } from "./rng.js";
import type { Rng } from "./rng.js";
import { OrderedObject } from "../serialize.js";
import type { GeneratedValue } from "../serialize.js";
import { NAME_RULES } from "./rules/name-rules.js";
import { scoreRule, tokenizeFieldName } from "./rules/types.js";
import type { RuleContext } from "./rules/types.js";

const MAX_NODES = 2_000;

export class MockGenerator {
  private readonly rng: Rng;
  private nodes = 0;

  constructor(
    private readonly program: ParsedProgram,
    private readonly options: GenerateOptions,
  ) {
    this.rng = createRng(options.seed);
  }

  generate(): GeneratedValue[] {
    const values: GeneratedValue[] = [];
    for (let i = 0; i < this.options.count; i++) {
      this.nodes = 0;
      values.push(this.generateObject(this.program.root, "", 0, new Set()));
    }
    return values;
  }

  private generateObject(
    type: ObjectType,
    path: string,
    depth: number,
    ancestors: ReadonlySet<string>,
  ): OrderedObject {
    if (depth > this.options.maxDepth || this.nodes > MAX_NODES) {
      return new OrderedObject([]);
    }
    if (type.name && ancestors.has(type.name)) {
      return new OrderedObject([]);
    }

    this.nodes++;
    const nextAncestors: ReadonlySet<string> = type.name
      ? new Set([...ancestors, type.name])
      : ancestors;

    const entries: Array<readonly [string, GeneratedValue]> = [];
    for (const field of type.fields) {
      if (field.optional && this.rng.bool(this.options.omitProbability)) {
        continue;
      }
      const childPath = path === "" ? field.outputName : `${path}.${field.outputName}`;
      if (field.nullable && this.rng.bool(this.options.nullProbability)) {
        entries.push([field.outputName, null]);
        continue;
      }
      const value = this.generateValue(
        field.type,
        field,
        childPath,
        depth,
        nextAncestors,
        type.name,
      );
      if (value !== undefined) entries.push([field.outputName, value]);
    }
    return new OrderedObject(entries);
  }

  private generateValue(
    type: TypeRef,
    field: Field,
    path: string,
    depth: number,
    ancestors: ReadonlySet<string>,
    parentName: string | undefined,
  ): GeneratedValue | undefined {
    if (depth > this.options.maxDepth) {
      return this.fallback(type);
    }

    switch (type.kind) {
      case "object":
        return this.generateObject(type, path, depth + 1, ancestors);
      case "array": {
        const length = this.rng.int(
          this.options.arrayLength.min,
          this.options.arrayLength.max,
        );
        const items: GeneratedValue[] = [];
        for (let i = 0; i < length && this.nodes <= MAX_NODES; i++) {
          const item = this.generateValue(
            type.item,
            field,
            `${path}[]`,
            depth + 1,
            ancestors,
            parentName,
          );
          items.push(item === undefined ? null : item);
        }
        return items;
      }
      case "record": {
        const entries: Array<readonly [string, GeneratedValue]> = [];
        const count = this.rng.int(1, 3);
        const keys = new Set<string>();
        for (let i = 0; i < count && this.nodes <= MAX_NODES; i++) {
          let key = this.rng.pick([
            "alpha",
            "beta",
            "gamma",
            "delta",
            "omega",
            "primary",
            "secondary",
            "default",
          ]);
          let suffix = 1;
          while (keys.has(key)) key = `${key}${suffix++}`;
          keys.add(key);
          const item = this.generateValue(
            type.value,
            field,
            `${path}.${key}`,
            depth + 1,
            ancestors,
            parentName,
          );
          entries.push([key, item === undefined ? null : item]);
        }
        return new OrderedObject(entries);
      }
      case "nullable":
        if (this.rng.bool(this.options.nullProbability)) return null;
        return this.generateValue(
          type.inner,
          field,
          path,
          depth,
          ancestors,
          parentName,
        );
      case "union": {
        const variant = this.rng.pick(type.variants);
        return this.generateValue(
          variant,
          field,
          path,
          depth,
          ancestors,
          parentName,
        );
      }
      case "enum":
        return type.values.length === 0 ? null : this.rng.pick(type.values);
      case "literal":
        return type.value;
      case "null":
        return null;
      case "undefined":
        return undefined;
      case "ref":
        // References are resolved before generation.
        return this.generatePrimitive("any", field, path, parentName);
      default:
        return this.generatePrimitive(type.kind, field, path, parentName);
    }
  }

  private generatePrimitive(
    kind: PrimitiveKind,
    field: Field,
    path: string,
    parentName: string | undefined,
  ): GeneratedValue {
    const { tokens, compact } = tokenizeFieldName(field.outputName);
    const ctx: RuleContext = {
      field,
      type: kind,
      tokens,
      compact,
      path,
      language: this.program.language,
      ...(parentName === undefined ? {} : { parentName }),
    };

    let bestRule: (typeof NAME_RULES)[number] | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const rule of NAME_RULES) {
      const score = scoreRule(rule, ctx);
      if (score === null) continue;
      if (score > bestScore) {
        bestScore = score;
        bestRule = rule;
      }
    }

    if (bestRule) {
      return bestRule.generate(ctx, this.rng) as GeneratedValue;
    }
    return this.defaultPrimitive(kind);
  }

  private defaultPrimitive(kind: PrimitiveKind): GeneratedValue {
    switch (kind) {
      case "string":
        return sentence(this.rng, 4);
      case "number":
        return this.rng.int(1, 1000);
      case "integer":
        return this.rng.int(1, 1000);
      case "boolean":
        return this.rng.bool();
      case "date":
        return dateISO(this.rng);
      case "any":
        return null;
    }
  }

  private fallback(type: TypeRef): GeneratedValue {
    switch (type.kind) {
      case "object":
        return new OrderedObject([]);
      case "array":
        return [];
      case "record":
        return new OrderedObject([]);
      case "nullable":
        return null;
      case "union":
        return null;
      case "enum":
        return type.values.length > 0 ? this.rng.pick(type.values) : null;
      case "literal":
        return type.value;
      case "null":
      case "undefined":
      case "ref":
        return null;
      default:
        return this.defaultPrimitive(type.kind);
    }
  }
}
