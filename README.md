# Structo core

The TypeScript engine behind Structo. It turns a TypeScript interface or Go
struct into deterministic, realistic mock JSON.

The implementation lives in [`v2/`](./v2). See [`v2/README.md`](./v2/README.md)
for the API, supported syntax, rule engine and integration notes.

## Status

- **Go backend retired.** The last Go implementation is preserved at tag
  [`v1-go-final`](https://github.com/hayzedd2/structo/releases/tag/v1-go-final)
  and was removed from `main`.
- **TypeScript core is canonical.** The frontend embeds a synced copy and runs
  it in-process; no separate backend is required.

## Layout

```
v2/
  src/      parser (TypeScript compiler API + tree-sitter-go WASM),
            rule engine, seeded RNG, HTTP handler
  test/     parser, generator, determinism and contract tests
  scripts/  sync-frontend.mjs
PLAN.md     original rewrite plan and phase status
```

## Development

```bash
cd v2
npm install
npm test
npm run typecheck
npm run dev          # http://localhost:8080
```

`POST /generate-mock` accepts the legacy `interface` / `count` / `language`
body plus optional `seed`, `arrayLength`, `nullProbability` and
`omitProbability`.

## Frontend

The app lives at
[`hayzedd2/structo-app`](https://github.com/hayzedd2/structo-app) and deploys on
Vercel. It serves the generator from `POST /api/send-mock`.

After changing the core, sync it into the app:

```bash
cd v2
npm run sync:frontend   # writes ../structo-app/lib/structo
```

## Infrastructure

- **Vercel** hosts the frontend and the generator route.
- **Render** hosted the retired Go service (`structo.onrender.com`). The
  service should be deleted or suspended in the Render dashboard; nothing in
  this repo deploys to it anymore.
