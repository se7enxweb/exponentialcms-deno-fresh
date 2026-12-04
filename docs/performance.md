# Performance

**What this is.** What the middleware and handlers cost, what the queries cost, and how to keep a Fresh site fast and
within the CMS's rate limits. **When to use it.** Pages feel slow, or you plan capacity.

Quick example, parallel queries in one route (their tags are joined):

```ts
export const handler = define.handlers({
  async GET(ctx) {
    const [article, menu] = await Promise.all([
      ctx.state.exponential.query<{ node: { name: string } | null }>('{ node(urlAlias: "news") { name } }'),
      ctx.state.exponential.query<{ children: { nodes: { name: string }[] } }>('{ children(parentId: 2) { nodes { name } } }'),
    ]);
    return new Response(`${article.node?.name ?? ''} / ${menu.children.nodes.length}`);
  },
});
```

## What the package costs

Next to nothing: one cookie lookup and one `Set` per request, and one header write after the route. The webhook
handler reads at most `limitBytes` and computes one HMAC. No connection, no cache, no state between requests.

## What costs

| Cost | Remedy |
|---|---|
| each `query()` is a request to the CMS (an ad-hoc query costs the server about 50 ms) | one query per page with fragments and aliases; `Promise.all` for independent ones |
| pages rendered on every request | a CDN with long `s-maxage` and tag purges: a cached page costs the CMS nothing |
| anonymous rate limit (120 requests a minute per IP) shared by all your server's requests | cache; the server's response cache for persisted queries; a public read key with its own limit |
| `totalCount`, deep lists | ask only for what you show; small `limit` on inner lists |

The client's `persisted()` (stored queries, answered by the server's cache in about 1 ms) is not routed through
`ctx.state`; its tags are not noted. For pages behind a CDN, tag purging usually matters more than the server's cache.

## Timeouts

Set the client's `timeoutMs` below your page budget (for example 5 s on Deno Deploy), so a slow CMS gives a quick
error page rather than a hanging request.
