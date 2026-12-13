import { describe, expect, it } from "vitest";
import { parseGo } from "../src/parsers/go.js";
import { StructoError } from "../src/errors.js";

describe("Go parser", () => {
  it("parses structs, json tags and optional fields", async () => {
    const program = await parseGo(`
      package models

      type User struct {
        ID        string  \`json:"id"\`
        Email     string  \`json:"email"\`
        Age       *int    \`json:"age,omitempty"\`
        Ignored   string  \`json:"-"\`
        NoTag     bool
      }
    `);
    expect(program.rootName).toBe("User");
    expect(program.root.fields.map((field) => field.outputName)).toEqual([
      "id",
      "email",
      "age",
      "NoTag",
    ]);
    const age = program.root.fields.find((field) => field.outputName === "age")!;
    expect(age.optional).toBe(true);
    expect(age.type.kind).toBe("integer");
    const noTag = program.root.fields.find((field) => field.outputName === "NoTag")!;
    expect(noTag.optional).toBe(false);
  });

  it("supports slices, maps, time.Time and inline structs", async () => {
    const program = await parseGo(`
      type User struct {
        Tags      []string
        Scores    map[string]int
        CreatedAt time.Time
        Nested    struct {
          Enabled bool
        }
      }
    `);
    const [tags, scores, createdAt, nested] = program.root.fields;
    expect(tags!.type.kind).toBe("array");
    expect(scores!.type.kind).toBe("record");
    expect(createdAt!.type.kind).toBe("date");
    expect(nested!.type.kind).toBe("object");
    expect(nested!.type.kind === "object" && nested!.type.fields[0]!.outputName).toBe(
      "Enabled",
    );
  });

  it("resolves named structs and flattens embedded structs", async () => {
    const program = await parseGo(`
      type User struct {
        ID      string  \`json:"id"\`
        Address
        Contact *Contact
      }

      type Address struct {
        Street string \`json:"street"\`
        City   string \`json:"city"\`
      }

      type Contact struct {
        Email string \`json:"email"\`
      }
    `);
    expect(program.root.fields.map((field) => field.outputName)).toEqual([
      "id",
      "street",
      "city",
      "Contact",
    ]);
    const contact = program.root.fields.find((field) => field.outputName === "Contact")!;
    expect(contact.type.kind).toBe("object");
  });

  it("expands multi-name field declarations", async () => {
    const program = await parseGo(`
      type Pair struct {
        A, B string
        X, Y int
      }
    `);
    expect(program.root.fields.map((field) => field.outputName)).toEqual([
      "A",
      "B",
      "X",
      "Y",
    ]);
  });

  it("supports a tagged embedded struct as a named field", async () => {
    const program = await parseGo(`
      type User struct {
        Address \`json:"home"\`
      }
      type Address struct { Street string }
    `);
    expect(program.root.fields[0]!.outputName).toBe("home");
    expect(program.root.fields[0]!.name).toBe("Address");
  });

  it("supports Go type aliases and skips ignored json tags", async () => {
    const program = await parseGo(`
      type User = struct {
        ID      string \`json:"id"\`
        Ignored string \`json:"-,omitempty"\`
      }
    `);
    expect(program.rootName).toBe("User");
    expect(program.root.fields.map((field) => field.outputName)).toEqual(["id"]);
  });

  it("honours an empty json name with omitempty", async () => {
    const program = await parseGo(`
      type User struct {
        Email string \`json:",omitempty"\`
      }
    `);
    expect(program.root.fields[0]).toMatchObject({
      outputName: "Email",
      optional: true,
    });
  });

  it("keeps the first struct as the root", async () => {
    const program = await parseGo(`
      type First struct { A string }
      type Second struct { B string }
    `);
    expect(program.rootName).toBe("First");
  });

  it("rejects missing structs and unsupported types", async () => {
    await expect(parseGo(`package p`)).rejects.toThrowError(/expected a Go struct/);
    await expect(parseGo(`type User struct { Callback func() }`)).rejects.toThrowError(
      StructoError,
    );
    await expect(
      parseGo(`type User struct { Value Missing }`),
    ).rejects.toThrowError(/unknown type "Missing"/);
  });
});
