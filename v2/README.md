# Structo v2 core

A TypeScript rewrite of the Structo mock-data backend. It parses a TypeScript
interface (or Go struct) with a **real AST** and generates deterministic,
realistic fake JSON.

The legacy endpoint, request body and response shape are preserved. New request
fields are additive and optional.

## Quick start

```bash
cd v2
npm install
npm test
npm run dev
```

```bash
curl -s -X POST http://localhost:8080/generate-mock \
  -H 'content-type: application/json' \
  -d '{
    "interface": "interface User { id: string; email: string; age: number }",
    "count": 3,
    "language": "typescript",
    "seed": 42
  }'
```

## API

`POST /generate-mock`

```json
{
  "interface": "interface User { id: string; email: string }",
  "count": 3,
  "language": "typescript",
  "seed": 42,
  "arrayLength": { "min": 2, "max": 4 },
  "nullProbability": 0.2,
  "omitProbability": 0.2
}
```

| Field | Required | Description |
| --- | --- | --- |
| `interface` | yes | TypeScript interface/object type, or a Go struct declaration |
| `count` | yes | Number of objects, 1–100 |
| `language` | yes | `typescript`/`ts`, `go`/`golang` |
| `seed` | no | uint32; same input + seed = byte-identical output |
| `arrayLength` | no | `{ min, max }`, 0–20; defaults to `{ min: 2, max: 4 }` |
| `nullProbability` | no | 0–1 for `T \| null` values, defaults to `0.2` |
| `omitProbability` | no | 0–1 for optional fields, defaults to `0.2` |

Response: a JSON array of objects, with keys in source declaration order.

Response headers:

- `x-structo-seed` — the seed used (generated when omitted)
- `x-structo-language` — resolved language
- `x-structo-root` — parsed root type name

Errors keep the legacy `{ "error": "..." }` shape and add field details:

```json
{
  "error": "unsupported type \"Callback\"",
  "fields": [{ "name": "Callback", "reason": "unsupported type \"Callback\"" }]
}
```

## Generation rules

Rules are scored and the most specific match wins. Field names are tokenized
(`productName` → `["product","name"]`, `created_at` → `["created","at"]`), so
`productName` no longer falls through to the generic `name` rule.

Highlights:

- `email`, `firstName`, `lastName`, `name`, `username`, `phone`, `address`,
  `city`, `country`, `zip`, `latitude`, `longitude`
- `id`/`uuid` → UUID v4, `createdAt`/`*At` → ISO dates
- `price` → number (or a string when the field type is `string`)
- `productName`, `companyName`, `jobTitle`, `currency`, `rating`, `count`
- `url`, `ipv4`, `ipv6`, `userAgent`, `creditCard`, `ssn`
- `color`/`hexColor`, `language`, `timezone`, `slug`, `version`, `status`
- arrays, records, nested objects, enums, literal unions, recursive types

Type correctness always wins over name heuristics: a `number` field named
`price` stays numeric; `any`/`unknown` falls back to `null`.

## Supported TypeScript

- `interface`, object type aliases, `extends`, intersections
- `string`, `number`, `boolean`, `Date`, `any`, `unknown`
- `T[]`, `Array<T>`, tuples, `ReadonlyArray<T>`, `Set<T>`
- `Record<K,V>`, `Map<K,V>`
- literal unions → enums, enum declarations
- nullable (`| null`) and optional (`?`) fields
- inline object types, `Partial`/`Required`/`Readonly`/`Promise`/`NonNullable`
- recursions are bounded by depth and a node budget

Unsupported constructs (functions, `keyof`, conditional/mapped/template types,
`Pick`/`Omit`/`Exclude`/`Extract`, unknown named types) return a 400 with the
offending field.

## Supported Go

- `type X struct { ... }` (with or without a `package` clause)
- `json:"name"`, `json:",omitempty"`, `json:"-"`
- pointers → optional, slices/arrays, maps → records
- `time.Time`, `time.Duration`, common `uuid`/`sql.Null*` types
- inline structs, named struct references, embedded structs (flattened)
- multiple names per declaration (`A, B string`)
- Go type aliases (`type X = struct { ... }`)

Unknown named types return a 400.

> The **first** object/struct declaration in the snippet is the root, matching
> the legacy parser.

## Architecture

```
src/
  ir.ts                    language-agnostic type model
  contract.ts              request/response types, defaults, limits
  validate-request.ts      request validation + seed resolution
  generate.ts              parse → generate orchestration
  parsers/
    typescript.ts          TypeScript compiler API front-end
    go.ts                  tree-sitter-go (WASM) front-end
    resolve.ts             references, inheritance, intersections, embedding
  generator/
    engine.ts              rule selection + value orchestration
    rng.ts                 seedable sfc32 PRNG
    rules/name-rules.ts    ordered, scored field-name rules
    primitives.ts          fake value primitives
    data.ts                deterministic data lists
  serialize.ts             key-order-preserving serializer
  http/handler.ts          framework-agnostic Request → Response
  dev/server.ts            local Node server (CORS for :3000)
```

## Using it in the frontend app

The handler is framework-agnostic. The frontend (`structo-app`) keeps its
existing `/api/send-mock` route and embeds a synced copy of this core:

```ts
// structo-app/app/api/send-mock/route.ts
import { handleGenerateMock } from "@/lib/structo/http/handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = handleGenerateMock;
```

Push source changes into the app with:

```bash
npm run sync:frontend   # v2/src -> ../structo-app/lib/structo
```

The sync strips the `.js` extensions from relative imports so Next's bundler
can resolve them, and removes `src/dev`. `lib/structo` is generated; never edit
it directly.

Two WASM assets are involved: `web-tree-sitter/tree-sitter.wasm` (runtime) and
`lib/structo/parsers/go/wasm/tree-sitter-go.wasm` (grammar). `next.config.ts`
marks `web-tree-sitter` and `typescript` as server-external packages and adds
both WASM files to `outputFileTracingIncludes` for the route.

### WASM files

The Go parser needs two WASM files: `web-tree-sitter/tree-sitter.wasm` (runtime)
and `tree-sitter-go.wasm` (grammar, bundled in `src/parsers/go/wasm/`). If the
bundler does not copy them, point the parser at them explicitly:

```bash
STRUCTO_TREE_SITTER_WASM=/absolute/path/tree-sitter.wasm
STRUCTO_GO_WASM=/absolute/path/tree-sitter-go.wasm
```

or include them in the trace, e.g. Next's
`outputFileTracingIncludes` for the route. Cache-friendly: the parser is
initialized once per process.

The committed grammar WASM comes from
[`tree-sitter-wasms`](https://github.com/Gregoor/tree-sitter-wasms) 0.1.13
(Unlicense). To update it:

```bash
npm i -D tree-sitter-wasms
cp node_modules/tree-sitter-wasms/out/tree-sitter-go.wasm src/parsers/go/wasm/
npm uninstall tree-sitter-wasms
```

## Development

```bash
npm test          # 35+ tests: parsers, rules, determinism, HTTP contract
npm run typecheck
npm run build     # emits dist/ and copies the Go grammar WASM
npm run spike:ts  # phase-0 proof: TypeScript compiler API
npm run spike:go  # phase-0 proof: tree-sitter-go WASM
```

## Known limitations / next steps

- Single-snippet type resolution; cross-file imports are not followed.
- Generic type parameters are not substituted.
- `Pick`/`Omit`/conditional/mapped types are rejected with a clear error.
- No locale support yet.
- Root selection is the first declaration (legacy behaviour); a future
  `rootName` option could make this explicit.
- The frontend integration is done; deploying the app and retiring the Go
  service are the remaining migration steps.
