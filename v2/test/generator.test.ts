import { describe, expect, it } from "vitest";
import { generateMock, stringifyOrdered, toPlain } from "../src/index.js";
import {
  FIRST_NAMES,
  PRODUCT_ADJECTIVES,
  PRODUCT_NOUNS,
} from "../src/generator/data.js";

interface GeneratedUser {
  id: unknown;
  email: unknown;
  productName: unknown;
  price: unknown;
  companyName: unknown;
  role: unknown;
  tags: unknown;
  createdAt: unknown;
  nickname: unknown;
  age?: unknown;
  anything: unknown;
  active: unknown;
}

const USER_SOURCE = `
interface User {
  id: string;
  email: string;
  productName: string;
  price: number;
  companyName: string;
  role: "admin" | "user";
  tags: string[];
  createdAt: Date;
  nickname: string | null;
  age?: number;
  anything: any;
  active: boolean;
}
`;

function generateUser(
  overrides: Record<string, unknown> = {},
): Promise<{ values: GeneratedUser[]; seed: number; raw: unknown }> {
  return generateMock({
    interface: USER_SOURCE,
    count: 5,
    language: "typescript",
    seed: 123,
    nullProbability: 0,
    omitProbability: 0,
    ...overrides,
  }).then((result) => ({
    values: toPlain(result.data) as GeneratedUser[],
    seed: result.seed,
    raw: result.data,
  }));
}

describe("generator", () => {
  it("generates the requested number of objects", async () => {
    const { values } = await generateUser({ count: 3 });
    expect(values).toHaveLength(3);
  });

  it("respects field types and realistic field names", async () => {
    const { values } = await generateUser();
    for (const user of values) {
      expect(user.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(user.email).toMatch(/^[a-z]+\.[a-z]+\d+@[a-z.]+$/);
      expect(typeof user.price).toBe("number");
      expect(typeof user.companyName).toBe("string");
      expect(user.role === "admin" || user.role === "user").toBe(true);
      expect(Array.isArray(user.tags)).toBe(true);
      expect((user.tags as unknown[]).every((tag) => typeof tag === "string")).toBe(
        true,
      );
      expect(new Date(user.createdAt as string).toISOString()).toBe(user.createdAt);
      expect(user.anything).toBeNull();
      expect(typeof user.active).toBe("boolean");

      const [adjective, ...rest] = String(user.productName).split(" ");
      expect(PRODUCT_ADJECTIVES).toContain(adjective as never);
      expect(PRODUCT_NOUNS).toContain(rest.join(" ") as never);
    }
  });

  it("is byte-for-byte deterministic for the same seed", async () => {
    const first = await generateUser();
    const second = await generateUser();
    expect(stringifyOrdered(first.raw)).toBe(stringifyOrdered(second.raw));
  });

  it("uses optional and nullable probabilities", async () => {
    const omitted = await generateUser({ omitProbability: 1, nullProbability: 1 });
    for (const user of omitted.values) {
      expect("age" in user).toBe(false);
      expect(user.nickname).toBeNull();
    }

    const present = await generateUser({ omitProbability: 0, nullProbability: 0 });
    for (const user of present.values) {
      expect("age" in user).toBe(true);
      expect(typeof user.nickname).toBe("string");
    }
  });

  it("matches rules through compact aliases and suffix tokens", async () => {
    const result = await generateMock({
      interface: `interface Aliases {
        fname: string;
        zipCode: string;
        productSku: string;
        imageUrl: string;
        createdTimestamp: number;
      }`,
      count: 5,
      language: "typescript",
      seed: 21,
    });
    const values = toPlain(result.data) as Array<Record<string, unknown>>;
    for (const value of values) {
      expect(FIRST_NAMES).toContain(value.fname as never);
      expect(value.zipCode).toMatch(/^\d{5}$/);
      expect(value.productSku).toMatch(/^SKU-\d{6}$/);
      expect(value.imageUrl).toMatch(/^https:\/\//);
      expect(value.createdTimestamp).toBeGreaterThanOrEqual(1_600_000_000);
      expect(value.createdTimestamp).toBeLessThanOrEqual(1_800_000_000);
    }
  });

  it("honours the array length range", async () => {
    const { values } = await generateUser({
      arrayLength: { min: 0, max: 0 },
    });
    for (const user of values) expect(user.tags).toEqual([]);
  });

  it("preserves declaration order, including numeric-looking keys", async () => {
    const result = await generateMock({
      interface: `interface Weird { "10": string; "2": string; alpha: string }`,
      count: 1,
      language: "typescript",
      seed: 7,
    });
    const json = stringifyOrdered(result.data);
    expect(json.indexOf('"10"')).toBeLessThan(json.indexOf('"2"'));
    expect(json.indexOf('"2"')).toBeLessThan(json.indexOf('"alpha"'));
  });

  it("bounds recursive types", async () => {
    const result = await generateMock({
      interface: `interface Node { value: string; next?: Node }`,
      count: 1,
      language: "typescript",
      seed: 5,
      omitProbability: 0,
    });
    const json = stringifyOrdered(result.data);
    expect(() => JSON.parse(json)).not.toThrow();
    let depth = 0;
    let current = (toPlain(result.data) as Array<Record<string, unknown>>)[0];
    while (current && typeof current.next === "object" && current.next !== null) {
      depth++;
      current = current.next as Record<string, unknown>;
      if (depth > 20) break;
    }
    expect(depth).toBeLessThanOrEqual(10);
  });

  it("generates Go structs with json tag keys", async () => {
    const result = await generateMock({
      interface: `
        package models
        type User struct {
          ID        string \`json:"id"\`
          CreatedAt time.Time \`json:"createdAt"\`
          Age       *int \`json:"age,omitempty"\`
        }
      `,
      count: 2,
      language: "go",
      seed: 11,
      omitProbability: 0,
    });
    const values = toPlain(result.data) as Array<Record<string, unknown>>;
    expect(values[0]).toHaveProperty("id");
    expect(values[0]).toHaveProperty("createdAt");
    expect(values[0]).toHaveProperty("age");
    expect(values[0]).not.toHaveProperty("ID");
  });
});
