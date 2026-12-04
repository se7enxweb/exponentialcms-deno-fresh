# Security

**What this is.** What `@exponentialcms/deno-fresh` does to keep drafts, tokens and webhooks safe in a Fresh app, and
what remains your job. **When to use it.** Before going to production, and in code reviews of routes that use it.

Quick example, the three rules that matter most:

```ts
// 1. cached pages use an anonymous client (lib/exponential.ts)
// 2. the webhook secret comes from the environment, never from code
import { webhookHandler } from '@exponentialcms/deno-fresh';

export const handler = define.handlers(webhookHandler({
  secret: Deno.env.get('EXPONENTIAL_WEBHOOK_SECRET') ?? 'set-me',
  invalidate: (tags) => cdn.purgeTags(tags),
}));
// 3. user input reaches the API only as GraphQL variables: query(DOC, { alias: ctx.params['path'] })
```

## What the package does for you

| Risk | What it does |
|---|---|
| a draft in a CDN | any request with the preview cookie gets `private, no-store`, no tag header, no CDN cache header, `Vary: Cookie`, whatever the route set |
| a personal page in a CDN | a response that sets a cookie is made private; a private response gets no tags and loses CDN cache headers |
| a malformed cookie sent to the API | the token is used only when it is letters, digits, `_ . -` and at most 4096 characters, and only as the GraphQL variable `token` |
| tags of one visitor leaking to another | every request gets its own tag set on its own state |
| a CDN purge that misses | tags are never cut; an overflow switches CDN caching off for that page |
| header injection through tags | only tags of letters, digits, `_ . -` are written; a bad `prefix` fails at start-up |
| forged or replayed webhooks | HMAC-SHA-256 over the raw bytes, constant-time compare, 300 s timestamp window |
| huge webhook bodies | at most `limitBytes` (1 MiB) read, declared or streamed; 413 beyond |
| open redirects | the preview routes redirect only to paths of the same site |
| the preview token in scripts | the cookie is `HttpOnly`, `SameSite=Lax`, `Secure` on https |

## Your part

- **Clients:** anonymous for cached pages. A key renders what its owner may read; never let such a response be public.
- **Secrets:** in Deno Deploy's environment variables or your secret store. Never in islands, props, or `deno.json`.
- **Input:** never build query text from `ctx.params` or the query string; pass them as variables.
- **HTML:** rich text HTML from the server is editors' content: render it only if you trust your editors, or sanitize
  it (`@exponentialcms/richtext`). Escape every other string; JSX does that for you.
- **Cookie names:** on a domain whose subdomains you do not control, use `__Host-exp_preview` everywhere (both preview
  handlers and the middleware's `previewCookie`).
- **Behind a TLS-terminating proxy:** pass `secure: true` to `previewHandler`.
- **The webhook body:** no middleware may read it before the handler (the handler answers 500 then, and cannot verify).

## Reporting a vulnerability

Report privately to the maintainers (the repository's security policy on GitHub, or info@se7enx.com), not in a public
issue.
