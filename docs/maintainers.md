# Maintainer guide

**What this is.** How `@exponentialcms/deno-fresh` is built, tested and released, and how to change it: architecture,
build, CI, adding an option or a handler, following the client and Fresh, the release checklist. **When to use it.**
Before your first pull request and before every release.

Quick example, the full local check CI runs:

```bash
npm ci
npm run lint && npm run typecheck && npm test && npm run build && npm run check:cjs && npm run docs:check && npm run examples && npm pack --dry-run
```

## Architecture

One source file, `src/index.ts`, about 200 lines:

| Part | Built on (from `@exponentialcms/client`) |
|---|---|
| `exponentialMiddleware` | `readCookie`, `applyCacheTags`, `makePrivate`, `cdnCacheTagHeaders` (prefix check) |
| `webhookHandler` | `createWebhookReceiver` (with `maxBodyBytes`), `webhookResponse` |
| `previewHandler`, `previewExitHandler` | `createPreviewHandler`, `createPreviewExitHandler` |
| types | `FreshContextLike`, `FreshHandlerLike`: structural, so Fresh is never imported |

Design rules:

- **No Fresh import.** The types describe what is read. Fresh stays out of the dependency tree, and the package runs
  on Node for tests.
- **The client does the work.** Caching rules, webhook verification and preview checks live in the client, shared
  with every framework package; this package adapts them to Fresh's shapes. Fix rules there.
- **Private wins.** A preview, a cookie or a private `Cache-Control` always beats tagging.
- **Fail at start-up.** Option checks run when a middleware or handler is built.

## Build and scripts

| Script | Does |
|---|---|
| `npm run build` | ESM and CommonJS into `dist/` |
| `npm run typecheck`, `npm run lint`, `npm test` | as in every `@exponentialcms/*` package |
| `npm run check:cjs` | the CommonJS build loads |
| `npm run docs:api` | regenerates `docs/api-reference.md` from TSDoc |
| `npm run docs:check` | the API reference is current, every export has an example, every code block of README, docs and example READMEs compiles (blocks with several `// file.ts` sections are compiled per file) |
| `npm run examples` | compiles and runs every example against the mock |

`docs:check` and `examples` import the package by name, which resolves to `dist/`: build first. The doc blocks compile
against `scripts/doc-shims.d.ts` (Fresh and Deno) and `scripts/doc-globals.d.ts` (`define`, `client`, `cdn`,
`request`). On a shared host run builds niced and one at a time.

## CI

`.github/workflows/ci.yml` runs lint, typecheck, test, build, check:cjs, docs:check, examples and pack on Node 20, 22
and 24 for every push and pull request. `live.yml` runs daily against a live Exponential site (maintained with the
SDK's golden path).

## Changing things

### An option of the middleware

1. Add it to `ExponentialMiddlewareOptions` with a TSDoc comment that states the default.
2. Resolve it once when the middleware is built; validate it there.
3. Test it in `test/fresh.test.ts`; add it to [configuration.md](configuration.md), [middleware.md](middleware.md), and
   an example.

### A new handler

Wrap a client function the same way: `{ GET }` or `{ POST }` of `FreshHandlerLike`, building the client handler once.
TSDoc with an `@example` (CI enforces it), a section in the matching guide, an example with assertions.

### A new datatype or field

Nothing here: the package does not look into the data. Datatypes belong in `@exponentialcms/datatypes` and
`@exponentialcms/codegen`. If a new field changes cache tags, that is the server's and the client's business.

### Regenerating from the schema

There is no generated code in this package. App types come from `@exponentialcms/codegen`; regenerate them when the
site's `schemaHash` changes.

### Following the client

Raise the client dev dependency to a current commit when the client changes a rule this package relies on, run the
whole check, and note it in the changelog. Raise the peer range only when this package needs a new client API.

### Following Fresh

If Fresh changes its context or handler shapes, update `FreshContextLike`, `FreshHandlerLike`,
`scripts/doc-shims.d.ts` and `examples/_mock/fresh.ts` together; an incompatible change is a major version.

## Documentation rules

Every page opens with "What this is / When to use it" and a quick example; terms follow [glossary.md](glossary.md);
every option is in [configuration.md](configuration.md); every export has an `@example`; the top block of README.md
(title, badges, intro, status, install and quick start) is maintained with the SDK's golden path: add sections below it.

## Release checklist

A published version is permanent: never move, delete or re-create a tag, never re-publish a version.

1. Choose the version ([upgrading.md](upgrading.md)); check existing tags with `git tag -l 'v*' --sort=version:refname`
   and `npm view @exponentialcms/deno-fresh versions`.
2. Bump `version` and the CHANGELOG heading in one commit.
3. Full check on a clean checkout; CI green on `main`.
4. `npm pack` and inspect the tarball (`dist/`, `src/`, `docs/`, README, LICENSE, CHANGELOG).
5. A maintainer tags `v<version>`, publishes with the maintainers' credentials and creates the GitHub release.
