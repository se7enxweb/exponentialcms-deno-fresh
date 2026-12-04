# Configuration reference

**What this is.** Every option of every function of `@exponentialcms/deno-fresh`, with type, default and an example,
and the options of the client that pass through. **When to use it.** Whenever you set an option and want to know
exactly what it does.

Quick example, the middleware with every option set:

```ts
// routes/_middleware.ts
import { exponentialMiddleware } from '@exponentialcms/deno-fresh';

export default define.middleware(exponentialMiddleware({
  client,                                     // required
  cdn: 'cloudflare',                          // Cache-Tag
  prefix: 'blog-',                            // blog-c312, blog-l868 ...
  previewCookie: 'exp_preview',               // as previewHandler's cookieName
  stateKey: 'exponential',                    // ctx.state.exponential
  overflowCacheControl: 'public, max-age=60', // when the tags do not fit one header
}));
```

## `exponentialMiddleware(options)`

| Option | Type | Default | Description |
|---|---|---|---|
| `client` | `Pick<ExponentialClient, 'execute'>` | (required) | Runs the queries. Use an anonymous client for pages a CDN caches. Only `execute` is called, so a wrapper of your own fits. |
| `cdn` | `'exponential' \| 'cloudflare' \| 'fastly' \| 'netlify' \| 'akamai'` | `'exponential'` | Which tag header is written: `X-Exponential-Cache-Tags`, `Cache-Tag`, `Surrogate-Key`, `Netlify-Cache-Tag`, `Edge-Cache-Tag`. |
| `prefix` | `string` | `''` | Put in front of every tag (several sites in one CDN zone). Letters, digits, `_ . -` only; anything else throws `TypeError` when the middleware is built. Use the same prefix in the webhook's `tagPrefix`. |
| `previewCookie` | `string` | `'exp_preview'` | The cookie that marks a preview. Any value of it makes the response private; only a well-formed value is used as a token. Must match the `cookieName` of `previewHandler`. |
| `stateKey` | `string` | `'exponential'` | The key of `ctx.state`. Two middlewares on one route need different keys: with the same key the inner one replaces the outer one's state, and the outer one writes no tags. |
| `overflowCacheControl` | `string` | `'no-store'` | `Cache-Control` of a response whose tags do not fit one header (16 000 characters). Give a short public lifetime only if that much staleness is acceptable. |

```ts
import { exponentialMiddleware } from '@exponentialcms/deno-fresh';

// two sites in one Cloudflare zone, each with its own prefix and state key
export const blog = exponentialMiddleware({ client, cdn: 'cloudflare', prefix: 'blog-', stateKey: 'blog' });
```

## `query(document, variables?, options?)` (on `ctx.state.exponential`)

| Argument | Type | Default | Description |
|---|---|---|---|
| `document` | `TypedDocument<TData, TVariables> \| string` | (required) | The query, as for the client's `execute()`. |
| `variables` | `TVariables` | none | GraphQL variables. Values go to the API only as variables. |
| `options.previewDocument` | `string` | none | The query to run instead while the request carries a well-formed preview token; it gets `variables` plus `token`. |

`query` returns the data. It throws whatever the client throws (see [errors-and-retries.md](errors-and-retries.md)).

## `webhookHandler(options)`

All options of the client's `createWebhookReceiver`, plus `limitBytes`:

| Option | Type | Default | Description |
|---|---|---|---|
| `secret` | `string` | (required) | The end point's signing secret. Empty throws `TypeError` when the handler is built. |
| `invalidate` | `(tags, event) => void \| Promise<void>` | (required) | Purges the tags (your CDN, your cache). |
| `limitBytes` | `number` | `1048576` (`DEFAULT_BODY_LIMIT`) | The largest body; larger answers 413. A positive integer, checked when the handler is built. Replaces the receiver's `maxBodyBytes`. |
| `tagPrefix` | `string` | `''` | Put in front of every tag: the same as the middleware's `prefix`. |
| `onEvent` | `(event, info) => void \| Promise<void>` | none | Called after `invalidate`. |
| `toleranceSeconds` | `number` | `300` | How far the timestamp may be from now. |
| `rememberDeliveries` | `number` | `1000` | Delivery ids remembered (per isolate) to drop repeats. |

```ts
import { webhookHandler } from '@exponentialcms/deno-fresh';

export const handler = define.handlers(webhookHandler({
  secret: Deno.env.get('EXPONENTIAL_WEBHOOK_SECRET') ?? 'set-me',
  invalidate: (tags) => cdn.purgeTags(tags),
  tagPrefix: 'blog-',
  limitBytes: 256 * 1024,
}));
```

## `previewHandler(options)`

The client's `PreviewHandlerOptions`:

| Option | Type | Default | Description |
|---|---|---|---|
| `client` | `Pick<ExponentialClient, 'request'>` | (required) | Checks the token with `preview(token:)`. Needs no credentials. |
| `maxAgeSeconds` | `number` | `600` | Lifetime of the cookie (at least 1). Not finite throws `TypeError`. |
| `cookieName` | `string` | `'exp_preview'` | Letters, digits, `_` and `-`. Use `__Host-exp_preview` on shared domains, and the same name as the middleware's `previewCookie`. |
| `secure` | `boolean` | `true` on `https:` | Set `true` behind a proxy that ends TLS. |
| `path` | `string` | `'/'` | The cookie's `Path`. |

## `previewExitHandler(options?)`

| Option | Type | Default | Description |
|---|---|---|---|
| `cookieName` | `string` | `'exp_preview'` | As given to `previewHandler`. |
| `path` | `string` | `'/'` | As given to `previewHandler`. |

## The client's options

The client you pass in has its own options (siteaccess, auth, timeouts, retries, middleware): see the configuration
reference of `@exponentialcms/client`. The ones that matter most in a Fresh app:

| Client option | Recommendation |
|---|---|
| `siteaccess` | always set it; a Fresh app usually serves one siteaccess |
| `auth` | none (anonymous) for cached pages; see [authentication.md](authentication.md) |
| `timeoutMs` | lower than your page budget, e.g. `5_000` |
| `retry` | the default (3 attempts) is fine for pages |

## Environment variables

The package reads none. These names are the convention of these documents:

| Name | Holds |
|---|---|
| `EXPONENTIAL_URL` | the site address |
| `EXPONENTIAL_SITEACCESS` | the siteaccess |
| `EXPONENTIAL_WEBHOOK_SECRET` | the webhook end point's signing secret |
| `EXPONENTIAL_API_KEY` | a personal API key, only if a server-side route needs one |
