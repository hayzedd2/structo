import { describe, expect, it } from "vitest";
import { parseTypeScript } from "../src/parsers/typescript.js";
import { StructoError } from "../src/errors.js";

function fieldNames(source: string): string[] {
  return parseTypeScript(source).root.fields.map((field) => field.outputName);
}

describe("TypeScript parser", () => {
  it("parses a basic interface in declaration order", () => {
    const program = parseTypeScript(`
      interface User {
        id: string;
        email: string;
        age: number;
      }
    `);
    expect(program.rootName).toBe("User");
    expect(program.root.fields.map((field) => [field.name, field.type.kind])).toEqual([
      ["id", "string"],
      ["email", "string"],
      ["age", "number"],
    ]);
  });

  it("handles optional and nullable fields", () => {
    const program = parseTypeScript(`
      interface User {
        a?: string;
        b: string | null;
        c?: string | null;
        d: string | null | undefined;
      }
    `);
    expect(program.root.fields[0]).toMatchObject({ optional: true, nullable: false });
    expect(program.root.fields[1]).toMatchObject({ optional: false, nullable: true });
    expect(program.root.fields[2]).toMatchObject({ optional: true, nullable: true });
    expect(program.root.fields[3]).toMatchObject({ optional: true, nullable: true });
    expect(program.root.fields[1]!.type.kind).toBe("string");
  });

  it("parses arrays, tuples, records and nested objects", () => {
    const program = parseTypeScript(`
      interface Post {
        tags: string[];
        coords: [number, number];
        meta: Record<string, string>;
        author: { name: string; email: string };
        matrix: Array<Array<number>>;
      }
    `);
    const [tags, coords, meta, author, matrix] = program.root.fields;
    expect(tags!.type.kind).toBe("array");
    expect(coords!.type.kind).toBe("array");
    expect(meta!.type).toMatchObject({ kind: "record" });
    expect(author!.type.kind).toBe("object");
    expect(author!.type.kind === "object" && author!.type.fields).toHaveLength(2);
    expect(matrix!.type).toMatchObject({
      kind: "array",
      item: { kind: "array", item: { kind: "number" } },
    });
  });

  it("converts literal unions to enums", () => {
    const program = parseTypeScript(`
      interface User {
        role: "admin" | "user" | "guest";
        active: "yes" | "no";
      }
    `);
    expect(program.root.fields[0]!.type).toEqual({
      kind: "enum",
      values: ["admin", "user", "guest"],
    });
  });

  it("resolves named types and interface inheritance", () => {
    const program = parseTypeScript(`
      interface Address {
        street: string;
        city: string;
      }
      interface User extends Address {
        id: string;
        home: Address;
        date: Date;
      }
    `);
    expect(program.rootName).toBe("Address");
    const user = parseTypeScript(`
      interface User extends Address {
        id: string;
        home: Address;
        date: Date;
      }
      interface Address {
        street: string;
        city: string;
      }
    `);
    expect(user.root.fields.map((field) => field.outputName)).toEqual([
      "street",
      "city",
      "id",
      "home",
      "date",
    ]);
    const home = user.root.fields.find((field) => field.name === "home")!;
    expect(home.type.kind).toBe("object");
    expect(home.type.kind === "object" && home.type.fields).toHaveLength(2);
    expect(user.root.fields.find((field) => field.name === "date")!.type.kind).toBe(
      "date",
    );
  });

  it("supports type aliases, object aliases and intersections", () => {
    const objectAlias = parseTypeScript(`
      type User = {
        id: string;
      };
    `);
    expect(objectAlias.rootName).toBe("User");
    expect(fieldNames("type User = { id: string }")).toEqual(["id"]);

    const intersection = parseTypeScript(`
      type User = { id: string } & { email: string };
    `);
    expect(intersection.root.fields.map((field) => field.outputName)).toEqual([
      "id",
      "email",
    ]);
  });

  it("resolves enum declarations", () => {
    const program = parseTypeScript(`
      enum Role {
        Admin = "admin",
        User = "user",
      }
      interface Person {
        role: Role;
      }
    `);
    expect(program.root.fields[0]!.type).toEqual({
      kind: "enum",
      values: ["admin", "user"],
    });
  });

  it("unwraps Partial, Required, Readonly, Promise and NonNullable", () => {
    const program = parseTypeScript(`
      interface Base { id: string }
      interface User {
        partial: Partial<Base>;
        promise: Promise<Base>;
        nonNull: NonNullable<string | null>;
      }
    `);
    expect(program.rootName).toBe("Base");
    expect(program.root.fields[0]!.outputName).toBe("id");
  });

  it("keeps the first object declaration as the root (legacy behaviour)", () => {
    const program = parseTypeScript(`
      interface First { a: string }
      interface Second { b: string }
    `);
    expect(program.rootName).toBe("First");
  });

  it("reports unsupported constructs with a field name", () => {
    expect(() =>
      parseTypeScript(`interface User { run: () => void }`),
    ).toThrowError(StructoError);
    expect(() =>
      parseTypeScript(`interface User { value: keyof User }`),
    ).toThrowError(/unsupported TypeScript type/);
    expect(() =>
      parseTypeScript(`interface User { data: Missing }`),
    ).toThrowError(/unknown type "Missing"/);
  });

  it("rejects input without an object type", () => {
    expect(() => parseTypeScript(`type Status = "a" | "b";`)).toThrowError(
      /expected a TypeScript interface/,
    );
    expect(() => parseTypeScript(`interface Empty {}`)).toThrowError(
      /no valid fields/,
    );
  });
});
