# Authentication

**What this is.** Which credentials a Fresh app should send to Exponential in each place, how to keep keys out of
islands, and what the preview and webhook routes check instead of a sign-in. **When to use it.** Before a page reads
anything the role *Anonymous* may not read, and before deploying.

Quick example, the anonymous client for pages and a keyed one for a server-only route:

```ts
// lib/exponential.ts
import { apiKey, createClient } from '@exponentialcms/client';

export const client = createClient({ url: Deno.env.get('EXPONENTIAL_URL') ?? 'https://www.example.com', siteaccess: 'site' });

// for a route that reads restricted content and is never cached publicly
export const editorClient = client.with({ auth: apiKey(Deno.env.get('EXPONENTIAL_API_KEY') ?? 'expk_missing') });
```

## What this package signs in with

Nothing of its own. The middleware runs your client's `execute()`, `previewHandler` runs your client's `request()`,
and `webhookHandler` checks the webhook's HMAC signature. Credentials are entirely the client's (`auth` option).

## Which client where

| Place | Client | Why |
|---|---|---|
| pages a CDN caches (the middleware's `client`) | anonymous | a cached page must show what every visitor may see |
| `previewHandler`'s `client` | anonymous is enough | the preview token is its own permission |
| a route that reads restricted content | a key (`apiKey`) or the visitor's OAuth token (`bearerToken`) | and make that response private |
| islands (browser code) | none, or a public read key | the browser can read anything you put there |

A page rendered with a key shows what the key's owner may read. If that page reaches a CDN, every visitor sees it.
When a route must use a key, set `Cache-Control: private, no-store` on its response; the middleware then writes no
tags and removes CDN cache headers.

## Keys on Deno Deploy

- Put keys and the webhook secret in the project's environment variables (the Deploy dashboard, or
  `deployctl deploy --env`), read them with `Deno.env.get()` on the server.
- Never read a secret in an island or pass it to one as a prop: islands are serialized into the page.
- A personal API key (`expk_...`) needs the scope `graphql:read`; mutations need `graphql:write` too.

## Visitors who sign in

The middleware takes one client for the whole app. For pages that depend on who is signed in, make a client per
request with the visitor's token and use it directly, and send the response private:

```ts
import { bearerToken } from '@exponentialcms/client';

export const handler = define.handlers({
  async GET(ctx) {
    const token = ctx.req.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
    const asVisitor = client.with({ auth: bearerToken(token) });
    const data = await asVisitor.request<{ currentUser: { name: string } }>('{ currentUser { name } }');
    return new Response(`Hello ${data.currentUser.name}`, { headers: { 'Cache-Control': 'private, no-store' } });
  },
});
```

Queries made this way bypass `ctx.state.exponential.query`, so they add no tags, which is right for a private page.

## What the routes check instead

| Route | Check |
|---|---|
| `previewHandler` | the token, with the site (`preview(token:)`); the site refuses an expired, changed or foreign token |
| `webhookHandler` | the HMAC-SHA-256 signature over the raw body with the end point's secret, and a timestamp within 300 s |
| `previewExitHandler` | none: it only drops a cookie |

More on the server side: [exponential-background.md](exponential-background.md#signing-in-anonymous-keys-tokens).
