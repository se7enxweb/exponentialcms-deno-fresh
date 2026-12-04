# The middleware (deep dive)

**What this is.** `exponentialMiddleware()` step by step: what it puts on `ctx.state`, what `query()` does, how the
response is changed, and how several middlewares combine. **When to use it.** You need to know exactly what happens to
a request, or something about tags or previews surprises you.

Quick example:

```ts
// routes/_middleware.ts
import { exponentialMiddleware } from '@exponentialcms/deno-fresh';

export default define.middleware(exponentialMiddleware({ client, cdn: 'cloudflare', prefix: 'site-' }));
```

## When it is built

`exponentialMiddleware(options)` runs once, when Fresh loads `_middleware.ts`. It resolves the defaults (`cdn`
`exponential`, `prefix` empty, `stateKey` `exponential`) and checks the prefix by building a test header: a bad prefix
throws `TypeError` at start-up.

## For each request

1. **Reads the preview cookie** (`previewCookie`, default `exp_preview`) from the request's `Cookie` header. If the
   cookie is present with any value, `preview` is `true`.
2. **Creates a tag set** for this request.
3. **Puts the state** on `ctx.state[stateKey]`: `{ query, cacheTags, preview }`.
4. **Runs the route**: `await ctx.next()`.
5. **Changes the response**:
   - preview request: `makePrivate` (`private, no-store`, no CDN cache header, no tag header, `Vary: Cookie`);
   - else, no tags collected: the response unchanged;
   - else: `applyCacheTags(headers, tags, { cdn, prefix, status, overflowCacheControl })`.
6. If the response's headers are immutable (a `fetch` answer returned as it is), it answers a copy with the changed
   headers.

## `query()`

```ts
export const handler = define.handlers({
  async GET(ctx) {
    const data = await ctx.state.exponential.query<{ node?: { name: string } | null; preview?: { name: string } | null }, { alias: string }>(
      'query Page($alias: String!) { node(urlAlias: $alias) { name } }',
      { alias: 'news' },
      { previewDocument: 'query Draft($alias: String!, $token: String!) { preview(token: $token) { name } }' },
    );
    return new Response((data.preview ?? data.node)?.name ?? '');
  },
});
```

| Situation | What runs | Tags noted |
|---|---|---|
| no preview cookie | `client.execute(document, variables)` | the answer's `cacheTags` |
| preview cookie, well-formed token, `previewDocument` given | `client.execute(previewDocument, { ...variables, token })` | none |
| preview cookie, malformed value or no `previewDocument` | `client.execute(document, variables)` | none (the response will be private anyway) |

A well-formed token is letters, digits, `_`, `.` and `-`, 1 to 4096 characters. `query()` throws whatever the client
throws; it returns `result.data` only. For the whole result (schema hash, request id), call the client yourself.

## The state

| Field | Type | |
|---|---|---|
| `query` | function | as above |
| `cacheTags` | `ReadonlySet<string>` | the tags noted so far, unprefixed; the same set the middleware writes |
| `preview` | `boolean` | whether the request carries the preview cookie |

The state is new for every request, so concurrent requests never share tags.

## Several middlewares

Fresh runs middlewares from the outermost folder inward. Two of this package's middlewares on the same route need
different `stateKey`s: with the same key, the inner one replaces the state object, the outer one's `query` is never
called, and the outer one writes no tags. Each writes its own tags into the same header, merged.

```ts
import { exponentialMiddleware } from '@exponentialcms/deno-fresh';

export const blog = exponentialMiddleware({ client, cdn: 'cloudflare', stateKey: 'blog' });
export const shop = exponentialMiddleware({ client: client.with({ siteaccess: 'shop' }), cdn: 'cloudflare', stateKey: 'shop' });
```

Type your state with both: `interface State { blog: ExponentialState; shop: ExponentialState }`.

## Interplay with other middlewares

- A middleware **inside** this one that sets headers on the response: the tags are added after it ran.
- A middleware **outside** this one that replaces the response: it decides; the tags may be lost.
- A middleware that adds `Set-Cookie` **inside**: the response is made private. Outside: it runs after the tagging; make
  sure it sets `Cache-Control: private` itself.
