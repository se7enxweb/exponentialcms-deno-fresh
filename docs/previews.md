# Previews (deep dive)

**What this is.** The whole preview flow in a Fresh app: the token, the routes, the pages, and why a draft can never
reach a CDN. **When to use it.** Letting editors see drafts as the site renders them.

Quick example, the two routes:

```ts
// routes/api/preview.ts
import { previewHandler } from '@exponentialcms/deno-fresh';

export const handler = define.handlers(previewHandler({ client }));

// routes/api/preview/exit.ts
import { previewExitHandler } from '@exponentialcms/deno-fresh';

export const handler = define.handlers(previewExitHandler());
```

## The flow

1. **A token.** An editor (or an admin plugin) calls the mutation `createPreviewToken(id, version, language, ttl)`
   (typed in `@exponentialcms/write`). The token is valid for `PreviewTokenTtl` (3600 s by default) for one version in
   one language.
2. **Enter.** The editor opens `/api/preview?token=<token>&to=/news/a`. `previewHandler` asks the site
   (`preview(token:)`), sets `exp_preview=<token>` (`HttpOnly`, `SameSite=Lax`, `Max-Age=600`, `Secure` on https) and
   redirects (307) to `/news/a`; any target that is not a path of this site becomes `/`.
3. **Pages.** The middleware sees the cookie: `ctx.state.exponential.preview` is `true`. `query()` runs the
   `previewDocument` with the variables plus `token`. The response is made private.
4. **Leave.** `/api/preview/exit?to=/news/a` drops the cookie.

## The page side

```ts
// routes/news/[alias].tsx
const PAGE = 'query Page($alias: String!) { node(urlAlias: $alias) { name } }';
const DRAFT = 'query Draft($alias: String!, $token: String!) { preview(token: $token) { name } }';

export const handler = define.handlers({
  async GET(ctx) {
    const data = await ctx.state.exponential.query<{ node?: { name: string } | null; preview?: { name: string } | null }>(
      PAGE,
      { alias: `news/${ctx.params['alias'] ?? ''}` },
      { previewDocument: DRAFT },
    );
    const content = data.preview ?? data.node;
    if (!content) return new Response('Not found', { status: 404 });
    return new Response(content.name, { headers: { 'Cache-Control': 'public, s-maxage=300' } });
  },
});
```

The `previewDocument` receives the page's variables too (here `$alias`); declare them, or the server refuses the query
as invalid. The preview token reads exactly the version it was made for, whatever the alias.

## Why a draft never reaches a CDN

Any request with the preview cookie, well-formed or not, gets `Cache-Control: private, no-store`, no tag header, no
CDN cache header (`CDN-Cache-Control`, `Cloudflare-CDN-Cache-Control`, `Surrogate-Control` ...) and `Vary: Cookie`,
whatever the route set. Make sure your CDN does not strip `Cookie` from requests to pages, or the app never sees the
preview.

## Options that must agree

| Middleware | `previewHandler` | `previewExitHandler` |
|---|---|---|
| `previewCookie` | `cookieName` | `cookieName` |
| | `path` | `path` |

## Answers of `previewHandler`

| Status | When |
|---|---|
| 307 | entered |
| 400 | no token, or not well-formed |
| 401 | the site refused the token |
| 405 | not `GET`/`HEAD` |
| 503 | the site could not be asked |
