import { LIMITS } from "../contract.js";
import { StructoError, isStructoError } from "../errors.js";
import { generateMock } from "../generate.js";
import { stringifyOrdered } from "../serialize.js";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
} as const;

/** Framework-agnostic handler; works with Next.js route handlers and Node. */
export async function handleGenerateMock(request: Request): Promise<Response> {
  try {
    const text = await request.text();
    if (text.length > LIMITS.maxSourceLength + 10_000) {
      throw new StructoError("request body is too large", {
        status: 413,
        code: "payload_too_large",
      });
    }

    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new StructoError("could not parse request data", {
        code: "invalid_json",
      });
    }

    const result = await generateMock(body);
    return new Response(stringifyOrdered(result.data), {
      status: 200,
      headers: {
        ...JSON_HEADERS,
        "x-structo-seed": String(result.seed),
        "x-structo-language": result.language,
        "x-structo-root": result.rootName,
      },
    });
  } catch (error) {
    const structoError = isStructoError(error);
    if (!structoError) {
      console.error("Structo internal error:", error);
    }
    const known = structoError
      ? error
      : new StructoError("internal server error", {
          status: 500,
          code: "internal_error",
        });
    const payload: Record<string, unknown> = { error: known.message };
    if (known.fields.length > 0) payload.fields = known.fields;
    return new Response(JSON.stringify(payload), {
      status: known.status,
      headers: JSON_HEADERS,
    });
  }
}
