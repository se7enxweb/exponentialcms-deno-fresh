# FAQ

**What this is.** Short answers to common questions about `@exponentialcms/deno-fresh`. **When to use it.** Before
opening an issue.

Quick example: *Does it import Fresh?* No; its types are structural, so this compiles and runs without Fresh:

```ts
import { exponentialMiddleware } from '@exponentialcms/deno-fresh';

const middleware = exponentialMiddleware({ client });
const response = await middleware({ req: new Request('https://www.example.com/'), state: {}, next: async () => new Response('ok') });
```

**Does it work with Fresh 1?** No. Fresh 1 middlewares take `(req, ctx)`; this package uses Fresh 2's `(ctx)`.

**Is it a Deno-only package?** It is an npm package that Deno imports with `npm:`. It also runs on Node, which is where
its tests and examples run.

**Does it cache anything itself?** No. It tags responses so your CDN can cache and purge them.

**Can I use the client directly in a route?** Yes, but those answers add no tags. Use `ctx.state.exponential.query`
for content the page shows.

**Why is my page private?** The request had the preview cookie, or the route set a cookie or a private
`Cache-Control`.

**How do I purge Deno Deploy's cache?** Deno Deploy does not purge by tag. Put a CDN with tag purging in front, or
purge an application cache of your own in `invalidate`.

**Can two sites share one CDN zone?** Yes: a `prefix` per site in the middleware, the same as `tagPrefix` in its
webhook route.

**Which Exponential versions?** 6.0 and later, with the GraphQL API on.

**Where is the server documentation?** [exponential-background.md](exponential-background.md), and
`doc/eng-us/features/6.0/graphql.md` in the Exponential repository.
