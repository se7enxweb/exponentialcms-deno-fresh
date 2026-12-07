# Documentation of @exponentialcms/deno-fresh

**What this is.** The map of every page about `@exponentialcms/deno-fresh`, the integration of the Exponential CMS
with Fresh 2 on Deno: a middleware that gives every route a `query` function and tags responses for your CDN, the
webhook route that purges what changed, and the draft preview routes. **When to use it.** Start here.

Quick example, the middleware every route below it uses:

```ts
// routes/_middleware.ts
import { exponentialMiddleware } from '@exponentialcms/deno-fresh';

export default define.middleware(exponentialMiddleware({ client, cdn: 'cloudflare' }));
```

## Start here

| You are | Read, in this order |
|---|---|
| **new to Exponential or to Fresh** | [getting-started.md](getting-started.md), [exponential-background.md](exponential-background.md), [examples 01 to 03](../examples/README.md), [glossary.md](glossary.md) |
| **a Fresh developer** wiring a site | [middleware.md](middleware.md), [caching.md](caching.md), [previews.md](previews.md), [webhooks.md](webhooks.md), [rendering-components.md](rendering-components.md), [rendering-ssr-ssg-edge.md](rendering-ssr-ssg-edge.md), [testing.md](testing.md) |
| **operations** (Deno Deploy, the CDN, the CMS) | [installation.md](installation.md), [security.md](security.md), [performance.md](performance.md), [troubleshooting.md](troubleshooting.md), [errors-and-retries.md](errors-and-retries.md) |
| **a maintainer** of this package | [maintainers.md](maintainers.md), [api-reference.md](api-reference.md), [upgrading.md](upgrading.md) |

## All pages

### Guides

| Page | What it covers |
|---|---|
| [getting-started.md](getting-started.md) | a Fresh app with Exponential content in six steps |
| [installation.md](installation.md) | `deno add`, import maps, npm, pnpm, Yarn, Bun; runtimes; what CI tests |
| [configuration.md](configuration.md) | every option of every function, with type, default and example |
| [authentication.md](authentication.md) | which client a Fresh app should use where; keys on Deno Deploy |
| [errors-and-retries.md](errors-and-retries.md) | what each part answers or throws, and what the client retries |
| [caching.md](caching.md) | purge tags on responses, CDNs, overflow, private answers |
| [rendering-ssr-ssg-edge.md](rendering-ssr-ssg-edge.md) | server rendering, islands, static pages, Deno Deploy |
| [i18n.md](i18n.md) | languages and siteaccesses in a Fresh app |
| [testing.md](testing.md) | testing routes without Fresh and without a site |
| [security.md](security.md) | drafts, tokens, webhooks, keys |
| [performance.md](performance.md) | what costs, what to cache |

### Deep dives

| Page | What it covers |
|---|---|
| [middleware.md](middleware.md) | `exponentialMiddleware` step by step, its state, several middlewares |
| [previews.md](previews.md) | the preview flow end to end |
| [webhooks.md](webhooks.md) | the revalidation route and purging a CDN |
| [rendering-components.md](rendering-components.md) | `RichText` and `ExpImage` for routes and islands |
| [guide.md](guide.md) | the whole package on one page |

### Reference

| Page | What it covers |
|---|---|
| [api-reference.md](api-reference.md) | every export, generated from the source's TSDoc |
| [exponential-background.md](exponential-background.md) | the server: end point, keys, siteaccesses, content model, datatypes, cache tags, events, webhooks |
| [glossary.md](glossary.md) | the terms these pages use |
| [troubleshooting.md](troubleshooting.md), [faq.md](faq.md) | help |
| [upgrading.md](upgrading.md) | versions and deprecation policy |
| [maintainers.md](maintainers.md) | architecture, build, CI, releasing |

## Conventions of these pages

- Code blocks are Fresh 2 code. A block that shows several files marks each with a `// path/to/file.ts` line; CI
  compiles each file as its own module.
- Short blocks use names your app has: `define` (from `utils.ts`), `client` (from `lib/exponential.ts`), `cdn` (your
  purge function) and `request`. Fresh and Deno are declared for the check in `scripts/doc-shims.d.ts`, since neither
  is a dependency of this package.
