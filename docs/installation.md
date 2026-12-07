# Installation

**What this is.** How to add `@exponentialcms/deno-fresh` (and its peer `@exponentialcms/client`) to a Fresh 2 app,
what each runtime needs, and what CI actually tests. **When to use it.** Setting up an app, or checking whether your
platform is covered.

Quick example:

```bash
deno add npm:@exponentialcms/client npm:@exponentialcms/deno-fresh
```

## Deno (the usual way)

`deno add` writes both into the import map of `deno.json`:

```json
{
  "imports": {
    "@exponentialcms/client": "npm:@exponentialcms/client@^1.0.0",
    "@exponentialcms/deno-fresh": "npm:@exponentialcms/deno-fresh@^1.0.0"
  }
}
```

Then import them by name. Without an import map, import `npm:@exponentialcms/deno-fresh` directly. The package is an
npm package (ESM and CommonJS, with types); Deno's npm support reads it as it is.

## Other package managers

The package runs anywhere Fresh 2 does, and its types are structural, so a Node toolchain that type-checks a Fresh
project can install it too:

| Tool | Command |
|---|---|
| npm | `npm install @exponentialcms/client @exponentialcms/deno-fresh` |
| pnpm | `pnpm add @exponentialcms/client @exponentialcms/deno-fresh` |
| Yarn | `yarn add @exponentialcms/client @exponentialcms/deno-fresh` |
| Bun | `bun add @exponentialcms/client @exponentialcms/deno-fresh` |

### Before the first npm release

Until 1.0.0 is on the npm registry, install from GitHub. Both packages build themselves on install (`prepare` runs
`npm run build`):

```bash
npm install github:se7enxweb/exponentialcms-client github:se7enxweb/exponentialcms-deno-fresh
```

In Deno, point the import map at a local build, or vendor the two packages (`deno install` with a `node_modules`
directory, `"nodeModulesDir": "auto"`). Pin commits for reproducible builds.

## Peer dependency

| Package | Range | Why |
|---|---|---|
| `@exponentialcms/client` | `^1.0.0` | the client you pass in, and the helpers this package is built on (`applyCacheTags`, `makePrivate`, the webhook receiver, the preview handlers) |
| `@exponentialcms/richtext` | `^1.0.0`, optional | only the `/preact` entry (`RichText`) imports it |
| `preact` | 10.19 or later, optional | only the `/preact` entry imports it; every Fresh project has it |

Use one copy of the client. Two copies (one in the import map, one pulled in elsewhere) work, but double the code.

## Runtimes

| Runtime | Version | Tested in CI | Notes |
|---|---|---|---|
| Node.js | 20, 22, 24 | yes, every push | the tests and the examples run here, with a stand-in for Fresh's router |
| Deno | 2.x | no | the target runtime; the package uses only Web APIs Deno has |
| Fresh | 2.x | no (Fresh is not installed) | the types are structural: `ctx.req`, `ctx.state`, `ctx.next()`, `define.handlers()` |
| Deno Deploy | current | no | as Deno; see [rendering-ssr-ssg-edge.md](rendering-ssr-ssg-edge.md) |
| Fresh 1.x | | no, not supported | Fresh 1 has another middleware signature (`(req, ctx)`) |

"No" means the package relies only on what that runtime documents, but CI does not run there. Report a problem on
one of them as a bug.

## Permissions

A Fresh app that uses this package needs:

| Permission | For |
|---|---|
| `--allow-net` (to your site's host and your CDN's API) | the client's requests, CDN purges |
| `--allow-env` (`EXPONENTIAL_URL`, `EXPONENTIAL_WEBHOOK_SECRET` ...) | reading configuration |

The package itself reads no environment variable and opens no connection; only the client and your `invalidate` do.

## Checking the installation

```ts
// check.ts: deno run check.ts
import { DEFAULT_BODY_LIMIT } from '@exponentialcms/deno-fresh';

console.log(DEFAULT_BODY_LIMIT); // 1048576
```
