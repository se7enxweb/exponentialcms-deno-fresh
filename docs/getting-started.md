# Getting started

**What this is.** A Fresh 2 app that renders Exponential content, tags its pages for a CDN, purges them when editors
publish, and shows drafts to editors: six steps. **When to use it.** You have a Fresh 2 app (or are about to create
one) and an Exponential site with the GraphQL API on.

Quick example, the three files that matter:

```ts
// utils.ts
import { createDefine } from 'fresh';
import type { ExponentialState } from '@exponentialcms/deno-fresh';

export interface State { exponential: ExponentialState }
export const define = createDefine<State>();

// routes/_middleware.ts
import { exponentialMiddleware } from '@exponentialcms/deno-fresh';

export default define.middleware(exponentialMiddleware({ client, cdn: 'cloudflare' }));

// routes/index.tsx
export const handler = define.handlers({
  async GET(ctx) {
    const data = await ctx.state.exponential.query<{ node: { name: string } | null }>('{ node(urlAlias: "/") { name } }');
    return new Response(data.node?.name ?? 'Home', { headers: { 'Cache-Control': 'public, s-maxage=300' } });
  },
});
```

## Before you start

| You need | Check |
|---|---|
| Deno 2 and a Fresh 2 app | `deno --version`; `deno run -Ar jsr:@fresh/init` makes a new app |
| an Exponential 6 site with the GraphQL API on in a siteaccess | `curl -s https://<host>/api/graphql -H 'Content-Type: application/json' -d '{"query":"{siteaccess{name}}"}'` |
| (for previews) editors who may create preview tokens | the mutation `createPreviewToken` |
| (for purging) a webhook end point on the site, and a CDN with a purge API | `./console exp:graphql:webhooks` on the site |

## Step 1: install

```bash
deno add npm:@exponentialcms/client npm:@exponentialcms/deno-fresh
```

This adds both to the import map of `deno.json`. More ways: [installation.md](installation.md).

## Step 2: the client and the state type

```ts
// lib/exponential.ts
import { createClient } from '@exponentialcms/client';

export const client = createClient({
  url: Deno.env.get('EXPONENTIAL_URL') ?? 'https://www.example.com',
  siteaccess: Deno.env.get('EXPONENTIAL_SITEACCESS') ?? 'site',
});
```

Anonymous, so cached pages show what every visitor may see. Then give your app's state the middleware's type in
`utils.ts` (see the quick example above).

## Step 3: the middleware

```ts
// routes/_middleware.ts
import { exponentialMiddleware } from '@exponentialcms/deno-fresh';

export default define.middleware(exponentialMiddleware({ client, cdn: 'cloudflare' }));
```

Every route below this file now has `ctx.state.exponential.query()`. Pick the `cdn` you use (`cloudflare`, `fastly`,
`netlify`, `akamai`), or leave it out to write the server's own header `X-Exponential-Cache-Tags`.

## Step 4: a page

```ts
// routes/[...path].tsx
import { page } from 'fresh';

const PAGE = 'query Page($alias: String!) { node(urlAlias: $alias) { name } }';

export const handler = define.handlers({
  async GET(ctx) {
    const data = await ctx.state.exponential.query<{ node: { name: string } | null }>(PAGE, { alias: ctx.params['path'] ?? '' });
    if (!data.node) return new Response('Not found', { status: 404 });
    return page({ data });
  },
});
```

Set the page's `Cache-Control` (for example `public, s-maxage=300` in a layout or the handler's headers). The
middleware then adds `Cache-Tag: ez-all,c312,l868,...`: the purge tags of every answer the page used.

## Step 5: purge when editors publish

```ts
// routes/api/revalidate.ts
import { webhookHandler } from '@exponentialcms/deno-fresh';

export const handler = define.handlers(webhookHandler({
  secret: Deno.env.get('EXPONENTIAL_WEBHOOK_SECRET') ?? 'set-me',
  invalidate: (tags) => cdn.purgeTags(tags),
}));
```

On the site: `./console exp:graphql:webhooks --add=front --url=https://www.example.com/api/revalidate --apply`, and
put the secret it shows once into the app's environment. See [webhooks.md](webhooks.md).

## Step 6: previews for editors

```ts
// routes/api/preview.ts
import { previewHandler } from '@exponentialcms/deno-fresh';

export const handler = define.handlers(previewHandler({ client }));
```

Then pass a `previewDocument` to `query()` in your pages. The whole flow: [previews.md](previews.md).

## Where next

| You want to | Read |
|---|---|
| know exactly what the middleware does | [middleware.md](middleware.md) |
| choose cache lifetimes and CDN settings | [caching.md](caching.md) |
| deploy to Deno Deploy | [rendering-ssr-ssg-edge.md](rendering-ssr-ssg-edge.md) |
| test your routes | [testing.md](testing.md) |
| every option | [configuration.md](configuration.md) |
