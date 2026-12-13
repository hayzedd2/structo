import { describe, expect, it } from "vitest";
import { handleGenerateMock } from "../src/http/handler.js";

function request(body: unknown): Request {
  return new Request("http://localhost/generate-mock", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("HTTP handler", () => {
  it("serves the legacy request shape and exposes the seed", async () => {
    const response = await handleGenerateMock(
      request({
        interface: "interface User { id: string; email: string }",
        count: 2,
        language: "typescript",
      }),
    );
    expect(response.status).toBe(200);
    expect(Number(response.headers.get("x-structo-seed"))).toBeGreaterThanOrEqual(0);
    const body = (await response.json()) as Array<Record<string, unknown>>;
    expect(Array.isArray(body)).toBe(true);
    expect(body).toHaveLength(2);
    expect(body[0]).toHaveProperty("id");
    expect(body[0]).toHaveProperty("email");
  });

  it("returns deterministic output when a seed is supplied", async () => {
    const body = {
      interface: "interface User { id: string; email: string }",
      count: 3,
      language: "typescript",
      seed: 42,
    };
    const first = await handleGenerateMock(request(body));
    const second = await handleGenerateMock(request(body));
    expect(await first.text()).toBe(await second.text());
    expect(first.headers.get("x-structo-seed")).toBe("42");
  });

  it("returns structured validation errors", async () => {
    const response = await handleGenerateMock(
      request({ interface: "interface User { id: string }", count: 0, language: "ts" }),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as {
      error: string;
      fields?: Array<{ name: string; reason: string }>;
    };
    expect(body.error).toMatch(/count/);
    expect(body.fields?.[0]).toMatchObject({ name: "count" });
  });

  it("rejects malformed JSON", async () => {
    const response = await handleGenerateMock(
      new Request("http://localhost/generate-mock", {
        method: "POST",
        body: "{not json",
      }),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/could not parse request data/);
  });

  it("rejects unsupported input languages", async () => {
    const response = await handleGenerateMock(
      request({ interface: "type User = { id: string }", count: 1, language: "java" }),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/unsupported language/);
  });
});
