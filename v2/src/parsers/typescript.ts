import ts from "typescript";
import type { LiteralValue, ParsedProgram } from "../ir.js";
import { StructoError, fieldIssue } from "../errors.js";
import type { RawField, RawProgram, RawType } from "./resolve.js";
import { resolveRawProgram } from "./resolve.js";

export function parseTypeScript(source: string): ParsedProgram {
  const sourceFile = ts.createSourceFile(
    "input.ts",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );

  const declarations = new Map<string, RawType>();
  let rootName: string | undefined;

  for (const statement of sourceFile.statements) {
    if (ts.isInterfaceDeclaration(statement)) {
      const name = statement.name.text;
      const inherited = heritageNames(statement);
      const raw: RawType = {
        kind: "object",
        name,
        fields: parseMembers(statement.members),
        ...(inherited === undefined ? {} : { extends: inherited }),
      };
      declarations.set(name, raw);
      rootName ??= name;
      continue;
    }

    if (ts.isTypeAliasDeclaration(statement)) {
      const name = statement.name.text;
      const raw = convertType(statement.type, name);
      if (raw.kind === "object" && raw.name === undefined) {
        raw.name = name;
      }
      declarations.set(name, raw);
      if (
        rootName === undefined &&
        (raw.kind === "object" ||
          raw.kind === "intersection" ||
          raw.kind === "ref")
      ) {
        rootName = name;
      }
      continue;
    }

    if (ts.isEnumDeclaration(statement)) {
      declarations.set(statement.name.text, {
        kind: "enum",
        values: enumValues(statement),
      });
    }
  }

  if (rootName === undefined) {
    throw new StructoError(
      "invalid format: expected a TypeScript interface or object type",
      {
        code: "invalid_format",
        fields: [fieldIssue("interface", "no interface or object type found")],
      },
    );
  }

  return resolveRawProgram({
    language: "typescript",
    rootName,
    declarations,
  } satisfies RawProgram);
}

function parseMembers(
  members: ts.NodeArray<ts.TypeElement> | readonly ts.TypeElement[],
): RawField[] {
  const fields: RawField[] = [];
  let index = 0;

  for (const member of members) {
    if (ts.isPropertySignature(member)) {
      const name = propertyName(member.name);
      const type = member.type
        ? convertType(member.type, name)
        : ({ kind: "any" } satisfies RawType);
      fields.push({
        name,
        outputName: name,
        type,
        optional: member.questionToken !== undefined,
        nullable: false,
        index: index++,
      });
      continue;
    }

    const memberName =
      "name" in member && member.name && ts.isPropertyName(member.name)
        ? member.name.getText()
        : undefined;
    throw new StructoError(
      memberName
        ? `unsupported member "${memberName}"; only property signatures are supported`
        : "unsupported member; only property signatures are supported",
      {
        code: "unsupported_member",
        fields: [
          fieldIssue(
            memberName ?? "interface",
            "only property signatures are supported",
          ),
        ],
      },
    );
  }

  return fields;
}

function propertyName(name: ts.PropertyName): string {
  if (ts.isIdentifier(name) || ts.isPrivateIdentifier(name)) return name.text;
  if (ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  if (ts.isComputedPropertyName(name)) {
    throw new StructoError("computed property names are not supported", {
      code: "unsupported_property",
      fields: [fieldIssue(name.getText(), "computed property names are not supported")],
    });
  }
  throw new StructoError(`unsupported property name "${name.getText()}"`, {
    code: "unsupported_property",
    fields: [fieldIssue(name.getText(), "unsupported property name")],
  });
}

function heritageNames(node: ts.InterfaceDeclaration): string[] | undefined {
  const names: string[] = [];
  for (const clause of node.heritageClauses ?? []) {
    if (clause.token !== ts.SyntaxKind.ExtendsKeyword) continue;
    for (const type of clause.types) {
      names.push(type.expression.getText());
    }
  }
  return names.length > 0 ? names : undefined;
}

function enumValues(node: ts.EnumDeclaration): LiteralValue[] {
  const values: LiteralValue[] = [];
  let next = 0;
  for (const member of node.members) {
    if (member.initializer) {
      const value = literalEnumValue(member.initializer);
      if (value !== undefined) {
        values.push(value);
        if (typeof value === "number") next = value + 1;
        continue;
      }
    }
    values.push(next++);
  }
  return values;
}

function literalEnumValue(expression: ts.Expression): LiteralValue | undefined {
  if (ts.isStringLiteral(expression)) return expression.text;
  if (ts.isNumericLiteral(expression)) return Number(expression.text);
  if (ts.isPrefixUnaryExpression(expression)) {
    if (
      expression.operator === ts.SyntaxKind.MinusToken &&
      ts.isNumericLiteral(expression.operand)
    ) {
      return -Number(expression.operand.text);
    }
  }
  if (ts.isParenthesizedExpression(expression)) {
    return literalEnumValue(expression.expression);
  }
  return undefined;
}

function convertType(node: ts.TypeNode, fieldName?: string): RawType {
  if (node.kind === ts.SyntaxKind.StringKeyword) return { kind: "string" };
  if (node.kind === ts.SyntaxKind.NumberKeyword) return { kind: "number" };
  if (node.kind === ts.SyntaxKind.BigIntKeyword) return { kind: "integer" };
  if (node.kind === ts.SyntaxKind.BooleanKeyword) return { kind: "boolean" };
  if (
    node.kind === ts.SyntaxKind.AnyKeyword ||
    node.kind === ts.SyntaxKind.UnknownKeyword ||
    node.kind === ts.SyntaxKind.ObjectKeyword ||
    node.kind === ts.SyntaxKind.VoidKeyword ||
    node.kind === ts.SyntaxKind.NeverKeyword
  ) {
    return { kind: "any" };
  }
  if (node.kind === ts.SyntaxKind.UndefinedKeyword) return { kind: "undefined" };
  if (node.kind === ts.SyntaxKind.NullKeyword) return { kind: "null" };

  if (ts.isLiteralTypeNode(node)) return literalType(node, fieldName);
  if (ts.isArrayTypeNode(node)) {
    return { kind: "array", item: convertType(node.elementType, fieldName) };
  }
  if (ts.isTupleTypeNode(node)) {
    const items = node.elements.map((element) => {
      if (ts.isNamedTupleMember(element)) {
        return convertType(element.type, fieldName);
      }
      if (ts.isRestTypeNode(element) || ts.isOptionalTypeNode(element)) {
        return convertType(element.type, fieldName);
      }
      return convertType(element, fieldName);
    });
    return {
      kind: "array",
      item: items.length === 0 ? { kind: "any" } : unionOfRaw(items),
    };
  }
  if (ts.isUnionTypeNode(node)) {
    return {
      kind: "union",
      variants: node.types.map((type) => convertType(type, fieldName)),
    };
  }
  if (ts.isIntersectionTypeNode(node)) {
    return {
      kind: "intersection",
      variants: node.types.map((type) => convertType(type, fieldName)),
    };
  }
  if (ts.isTypeLiteralNode(node)) {
    return { kind: "object", fields: parseMembers(node.members) };
  }
  if (ts.isParenthesizedTypeNode(node)) {
    return convertType(node.type, fieldName);
  }
  if (ts.isTypeOperatorNode(node)) {
    if (node.operator === ts.SyntaxKind.ReadonlyKeyword) {
      return convertType(node.type, fieldName);
    }
    throw unsupported(node, fieldName);
  }
  if (ts.isTypeReferenceNode(node)) {
    return typeReference(node, fieldName);
  }

  throw unsupported(node, fieldName);
}

function literalType(node: ts.LiteralTypeNode, fieldName?: string): RawType {
  const literal = node.literal;
  if (ts.isStringLiteral(literal)) return { kind: "literal", value: literal.text };
  if (ts.isNumericLiteral(literal)) {
    return { kind: "literal", value: Number(literal.text) };
  }
  if (ts.isBigIntLiteral(literal)) {
    return { kind: "literal", value: Number(literal.text.replace(/n$/, "")) };
  }
  if (ts.isPrefixUnaryExpression(literal)) {
    const value = literalEnumValue(literal);
    if (value !== undefined) return { kind: "literal", value };
  }
  if (literal.kind === ts.SyntaxKind.TrueKeyword) {
    return { kind: "literal", value: true };
  }
  if (literal.kind === ts.SyntaxKind.FalseKeyword) {
    return { kind: "literal", value: false };
  }
  if (literal.kind === ts.SyntaxKind.NullKeyword) return { kind: "null" };
  throw unsupported(node, fieldName);
}

function typeReference(node: ts.TypeReferenceNode, fieldName?: string): RawType {
  const name = node.typeName.getText();
  const args = node.typeArguments ?? [];
  const first = (): RawType => (args[0] ? convertType(args[0], fieldName) : { kind: "any" });

  switch (name) {
    case "Date":
      return { kind: "date" };
    case "String":
      return { kind: "string" };
    case "Number":
      return { kind: "number" };
    case "Boolean":
      return { kind: "boolean" };
    case "Object":
      return { kind: "any" };
    case "Array":
    case "ReadonlyArray":
    case "Set":
    case "ReadonlySet":
      return { kind: "array", item: first() };
    case "Map":
    case "ReadonlyMap":
      return {
        kind: "record",
        value: args[1] ? convertType(args[1], fieldName) : { kind: "any" },
      };
    case "Record":
      return {
        kind: "record",
        value: args[1] ? convertType(args[1], fieldName) : { kind: "any" },
      };
    case "Partial":
    case "Required":
    case "Readonly":
    case "Promise":
    case "NonNullable":
      return first();
    case "Pick":
    case "Omit":
    case "Exclude":
    case "Extract":
      throw unsupported(node, fieldName);
    default:
      return { kind: "ref", name };
  }
}

function unionOfRaw(types: RawType[]): RawType {
  const flat = types.flatMap((type) =>
    type.kind === "union" ? type.variants : [type],
  );
  if (flat.length === 1) return flat[0]!;
  if (flat.every((type) => type.kind === "literal")) {
    return {
      kind: "enum",
      values: flat.map((type) =>
        type.kind === "literal" ? type.value : null,
      ) as LiteralValue[],
    };
  }
  return { kind: "union", variants: flat };
}

function unsupported(node: ts.Node, fieldName?: string): StructoError {
  const text = node.getText().replace(/\s+/g, " ").slice(0, 60);
  const name = fieldName ?? "type";
  return new StructoError(`unsupported TypeScript type "${text}"`, {
    code: "unsupported_type",
    fields: [fieldIssue(name, `unsupported type "${text}"`)],
  });
}
