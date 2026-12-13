# Structo v2 — Rewrite Plan

## Goal

Rebuild the mock-data engine as a TypeScript core, with **real AST parsing** (not regex), a **deterministic, rule-based value generator**, and a response contract that keeps `structo.vercel.app` working.

Out of scope for v1: new input languages, LLM-generated values, multi-tenant/API keys, persistent storage.

## Prerequisite

This repo only contains the Go backend. Folding into the frontend requires access to the frontend repo (the one deployed at `structo.vercel.app`). We will create `v2/` here as a framework-agnostic core, then copy/import it into the frontend.

**The frontend is not needed until phase 5.** Phases 0–4 are fully self-contained in this repo.

## Target architecture

```
Request ──► HTTP adapter ──► parse (TS | Go) ──► normalize/resolve ──► validate
                                                                        │
Response ◄── ordered serializer ◄── generator engine ◄── IR ───────────┘
                                      │
                                      ├── seeded RNG
                                      ├── type rules (string/number/bool/date/array/object)
                                      └── name rules (email, price, productName, …)
```

### v2 layout (in this repo, later moved into frontend)

```
v2/
  src/
    ir.ts                     # language-agnostic type model
    contract.ts               # request/response types + limits
    http/handler.ts           # framework-agnostic (Request) => Response
    parsers/typescript.ts     # TypeScript compiler API
    parsers/go.ts             # tree-sitter-go (WASM) with fallback
    normalize.ts              # resolve refs, unions, nullability, optionality
    validate.ts               # IR validation + field-level errors
    generator/
      engine.ts               # rule selection + orchestration
      rng.ts                  # seedable PRNG (sfc32/mulberry32)
      rules/types.ts          # match(ctx) -> score, generate(ctx, rng)
      rules/type-rules.ts
      rules/name-rules.ts
      primitives/*.ts         # own value generators
    serialize.ts              # preserve key order
  test/
    fixtures/{ts,go}/
    golden/
```

The frontend drops in `app/generate-mock/route.ts`, which calls the same handler. Keeping the URL at `/generate-mock` (not `/api/...`) means only the frontend's backend base URL changes — the API path, body, and response stay identical. CORS and the 14-minute self-ping disappear.

## Core design: IR

```ts
type TypeRef =
  | { kind: 'string' | 'number' | 'integer' | 'boolean' | 'date' | 'any' }
  | { kind: 'literal'; value: string | number | boolean }
  | { kind: 'array'; item: TypeRef }
  | { kind: 'object'; name?: string; fields: Field[] }
  | { kind: 'record'; value: TypeRef }
  | { kind: 'enum'; values: (string | number)[] }
  | { kind: 'union'; variants: TypeRef[] }
  | { kind: 'null' }
  | { kind: 'undefined' }
  | { kind: 'ref'; name: string };

interface Field {
  name: string;          // source name
  outputName: string;    // JSON key (honors Go json tags)
  type: TypeRef;
  optional: boolean;     // `?`, `*T`, `omitempty`
  nullable: boolean;     // `| null`
  index: number;         // declaration order
}
```

Normalization flattens `T | null | undefined` into `nullable/optional` flags, converts literal unions to `enum`, and resolves `ref`s declared in the same snippet. Unresolved refs produce a clear 400 rather than silently becoming `null`.

## Parsers

**TypeScript** — use the `typescript` compiler API (already a likely frontend dependency):

- interfaces, type aliases, `extends`, intersections
- arrays (`T[]`, `Array<T>`), tuples (first element or fixed tuple)
- unions, literal unions → enums, nullable/optional detection
- inline object types → nested `object`
- `Record<K,V>` → `record`, `Date` → `date`, `any`/`unknown` → `any`
- unsupported constructs (functions, classes, generics with unresolved params) → field-level 400

**Go** — prefer `web-tree-sitter` + `tree-sitter-go` WASM (serverless-safe); fallback plan is a focused tokenizer for `type X struct { ... }` if the bundle/cold-start spike fails:

- multiple names per line, slices, pointers (`*T` → optional), maps → record
- `json:"name,omitempty"` controls **output key** and optionality (current code ignores tags)
- `time.Time` → date, `interface{}`/`any` → any, embedded fields, nested structs
- named types resolved within the snippet

## Generator: rule engine (the centerpiece)

Rules are scored; highest score wins, ties by registration order. Matching uses **tokenized field names** (camelCase, snake_case, kebab) plus type and path:

```ts
ctx = { field, path: 'user.address.city', tokens: ['user','address','city'], type, language, parent }
```

Precedence:

1. explicit type/format rules (`enum`, `date`, `record`, array item)
2. name rules by specificity — **all tokens must match**; longer/more specific wins
3. type defaults (`string` → word, `number` → int, …)
4. final fallback (safe literal, never `null` unless the type allows it)

Example rules:

| Rule         | Match                          | Generates                 |
| ------------ | ------------------------------ | ------------------------- |
| productName  | tokens `[product, name]`       | `Wireless Headphones`     |
| price        | token `price` + numeric type   | `129.99` (**number**)     |
| email        | token `email`                  | `ava.chen@example.com`    |
| id           | token `id` or `uuid`           | UUID v4                   |
| createdAt    | tokens contain `created` + `at`| ISO 8601 string           |
| creditCard   | tokens `credit` + `card`       | valid-looking card number |

Token matching eliminates the current bug where `productName` hits the generic `name` rule. Field type always wins for value shape: a `number` field named `price` stays numeric.

**Determinism:** seedable PRNG; same body + seed → byte-identical response. If no seed is supplied, generate one and return it in an `X-Structo-Seed` header (non-breaking). Additive request knobs:

```json
{
  "interface": "...",
  "count": 5,
  "language": "typescript",
  "seed": 1234,
  "arrayLength": { "min": 1, "max": 4 },
  "nullProbability": 0.2,
  "omitProbability": 0.2
}
```

Defaults preserve today's behavior (array length 2–4, optional/nullable probabilistic at ~20% but configurable). Optional fields may be omitted; nullable fields may be `null`. Both always produce a valid value otherwise.

**Output order:** build entries as an ordered list and serialize explicitly, so key order matches declaration order regardless of numeric-looking keys (Go field order + TS declaration order).

## Compatibility & error behavior

- Request: same `interface`, `count` (1–100), `language` (`typescript`, `golang`, `go`), plus optional additive fields.
- Response: array of objects, same shape and ordering.
- Errors: keep `{ "error": "..." }`, add optional `{ "fields": [{ "name", "reason" }] }`. Unknown types no longer abort parsing at the first field; all offending fields are reported.
- Input limits: max body size, max nesting depth, max fields; prevents trivial DoS.

## Testing

- Parser fixtures: ~30 TS + ~20 Go snippets covering every supported construct.
- Golden snapshots with fixed seeds.
- **Property test:** every generated object validates against its IR (types, nullability, array bounds, enums).
- Determinism test: repeated runs byte-identical.
- Contract test: legacy request → expected shape.
- Benchmark: 100 objects, simple + nested interfaces; target p95 < 50 ms.

## Phased delivery

0. **Spike (decision gate):** confirm the TypeScript compiler API and tree-sitter-go WASM run in the target runtime; measure bundle/cold start. Frontend repo access can wait.
1. **Scaffold:** `v2/` workspace, IR, contract, handler stub, contract tests.
2. **Parsers:** TypeScript first, then Go; fixture corpus; parity check against the old Go parser on the supported subset.
3. **Generator:** RNG, rule engine, type + name rules, optional/nullable/array behavior, ordered serializer, golden tests, known bug fixes.
4. **Hardening:** additive knobs, seed header, field-level errors, limits, benchmarks.
5. **Integration (first frontend work):** add `app/generate-mock/route.ts` to the frontend, repoint the frontend base URL, deploy preview, verify end-to-end.
6. **Retire:** keep the Go service live for a parity window, then archive (tag the last Go commit).

## Risks & mitigations

- **tree-sitter WASM on serverless** → spike in phase 0; fallback is a small hand-written Go struct parser.
- **TS references across files** → single-snippet resolution only; unresolved refs return a clear error.
- **Behavior changes** (numeric `price`, correct `productName`, probabilistic omissions) → intentional; golden tests document them; no frontend code depends on specific values.
- **Key ordering** → explicit ordered serializer.

## Implementation status

- [x] Phase 0 — spike: TypeScript compiler API + tree-sitter-go WASM both verified in Node.
- [x] Phase 1 — `v2/` scaffold, IR, contract, handler, tests.
- [x] Phase 2 — TypeScript and Go parsers with fixture coverage.
- [x] Phase 3 — seeded RNG, scored rule engine, realistic primitives, ordered output.
- [x] Phase 4 — additive knobs, seed header, structured field errors, limits, build.
- [x] Phase 5 — frontend integration: `structo-app` embeds a synced copy of `v2/src` in `lib/structo`, serves it from `POST /api/send-mock`, and the old proxy/CORS/warm-up code is gone.
- [x] Phase 6 — Go service retired from the repository: the last Go implementation is tagged `v1-go-final` and removed from `main`. The Render dashboard entry still needs to be deleted/suspended manually (no API credentials in this environment).

Implementation lives in `v2/`; see `v2/README.md` for usage and integration notes. The frontend is a sibling repository at `../structo-app`.

## Retirement checklist

- [x] Tag the final Go commit (`v1-go-final`).
- [x] Remove Go source, `go.mod`/`go.sum` and the warm-up loop from `main`.
- [x] Document that the frontend owns the generator and no backend URL is needed.
- [ ] Delete or suspend the `structo.onrender.com` service in Render.
- [ ] Remove `NEXT_PUBLIC_API_URL` from the Vercel project (it is no longer read).

## Resolved questions

- Seed surfacing: header only (`x-structo-seed`), no response-shape change.
- Unsupported/unresolved types: return a field-level 400 instead of silently
  degrading to `any`.
