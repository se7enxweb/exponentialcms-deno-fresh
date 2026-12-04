/**
 * @exponentialcms/deno-fresh: the Exponential CMS in Fresh 2 (Deno). A middleware that gives handlers and pages a
 * query function on ctx.state and tags the response with the purge tags of every answer, the webhook handler and the
 * draft preview handlers, all in the shape of Fresh's define.handlers(). The types are structural: nothing of Fresh is
 * imported.
 *
 *   // routes/_middleware.ts
 *   import { exponentialMiddleware } from '@exponentialcms/deno-fresh';
 *   export default define.middleware(exponentialMiddleware({ client, cdn: 'cloudflare' }));
 *
 *   // routes/[...path].tsx
 *   export const handler = define.handlers({
 *     async GET(ctx) {
 *       const data = await ctx.state.exponential.query(PAGE, { alias: ctx.params.path });
 *       return page({ data });
 *     },
 *   });
 */

import {
  PREVIEW_COOKIE,
  applyCacheTags,
  cdnCacheTagHeaders,
  createPreviewExitHandler,
  createPreviewHandler,
  createWebhookReceiver,
  makePrivate,
  readCookie,
  webhookResponse,
  type CdnName,
  type ExponentialClient,
  type PreviewHandlerOptions,
  type TypedDocument,
  type WebhookReceiverOptions,
} from '@exponentialcms/client';

/**
 * What the helpers read of Fresh's context: the request, the state object and `next()`. Fresh 2's `FreshContext`
 * has these and more, so a real context fits; the type is structural and Fresh is not imported.
 *
 * @example
 * ```ts
 * import { exponentialMiddleware, type FreshContextLike } from '@exponentialcms/deno-fresh';
 *
 * // a context of your own, in a test or another framework with the same shape
 * const ctx: FreshContextLike<Record<string, unknown>> = {
 *   req: new Request('https://www.example.com/news'),
 *   state: {},
 *   next: async () => new Response('<h1>News</h1>', { headers: { 'Cache-Control': 'public, s-maxage=300' } }),
 * };
 * const response = await exponentialMiddleware({ client })(ctx);
 * ```
 */
export interface FreshContextLike<State = Record<string, unknown>> {
  req: Request;
  state: State;
  next(): Promise<Response>;
}

/**
 * What the middleware puts on `ctx.state` (under `exponential`, or `stateKey`): `query()`, which returns the data of
 * an answer and notes its purge tags for the response; `cacheTags`, the tags noted so far; and `preview`, whether the
 * request carries the preview cookie (the response will then be private). Give your app's state this type.
 *
 * @example
 * ```ts
 * import { createDefine } from 'fresh';
 * import type { ExponentialState } from '@exponentialcms/deno-fresh';
 *
 * export interface State {
 *   exponential: ExponentialState;
 * }
 * export const define = createDefine<State>();
 *
 * export const handler = define.handlers({
 *   async GET(ctx) {
 *     const data = await ctx.state.exponential.query<{ node: { name: string } | null }>('{ node(urlAlias: "news") { name } }');
 *     console.log([...ctx.state.exponential.cacheTags], ctx.state.exponential.preview);
 *     return new Response(data.node?.name ?? 'Not found');
 *   },
 * });
 * ```
 */
export interface ExponentialState {
  /**
   * Runs a query: the data, with its purge tags noted for the response. With the preview cookie and a
   * previewDocument, the draft is read instead (the token is a GraphQL variable).
   */
  query<TData = unknown, TVariables extends Record<string, unknown> = Record<string, unknown>>(
    document: TypedDocument<TData, TVariables> | string,
    variables?: TVariables,
    options?: { previewDocument?: string },
  ): Promise<TData>;
  /** The purge tags of this request so far. */
  readonly cacheTags: ReadonlySet<string>;
  /** True when the request carries the preview cookie: the response will be private. */
  readonly preview: boolean;
}

/**
 * The options of {@link exponentialMiddleware}. Only `client` is required. See docs/configuration.md for each
 * option with its default.
 *
 * @example
 * ```ts
 * import type { ExponentialMiddlewareOptions } from '@exponentialcms/deno-fresh';
 *
 * const options: ExponentialMiddlewareOptions = {
 *   client,                                  // anonymous for pages a CDN caches
 *   cdn: 'cloudflare',                       // Cache-Tag
 *   prefix: 'blog-',                         // several sites in one CDN zone
 *   previewCookie: 'exp_preview',            // the same name as previewHandler's cookieName
 *   stateKey: 'exponential',                 // ctx.state.exponential
 *   overflowCacheControl: 'public, max-age=60',
 * };
 * ```
 */
export interface ExponentialMiddlewareOptions {
  /** The client of the site (anonymous for pages a CDN caches). */
  client: Pick<ExponentialClient, 'execute'>;
  /** The CDN whose tag header is written (default exponential: X-Exponential-Cache-Tags; cloudflare: Cache-Tag). */
  cdn?: CdnName;
  /** Put in front of every tag (several sites in one CDN zone). */
  prefix?: string;
  /** The preview cookie (default exp_preview). */
  previewCookie?: string;
  /**
   * The key of ctx.state (default exponential). Two middlewares with the same key clash: the inner one replaces the
   * outer one's state, so the outer one sees none of the tags. Give each its own key.
   */
  stateKey?: string;
  /**
   * Cache-Control when the tags do not fit into one header (default no-store: nothing caches a page a purge cannot
   * reach). Give e.g. 'public, max-age=60' only if a minute of stale content is acceptable.
   */
  overflowCacheControl?: string;
}

const TOKEN = /^[\w.-]{1,4096}$/;

function withHeaders(response: Response, change: (headers: Headers) => void): Response {
  try {
    change(response.headers);
    return response;
  } catch {
    // the headers of some responses are immutable (a fetch answer passed through): a copy carries them
    const copy = new Response(response.body, response);
    change(copy.headers);
    return copy;
  }
}

/**
 * The middleware: puts `query` (and the collected `cacheTags`, `preview`) on `ctx.state`, runs the route with
 * `ctx.next()`, then writes the purge tags of every answer on the response by the rules of `applyCacheTags` of the
 * client: joined with tags the route set, none on a private response, a response that sets a cookie is made private,
 * a non-2xx response is not tagged, and `no-store` (or `overflowCacheControl`) when the tags do not fit one header. A
 * request with the preview cookie gets a private response (`makePrivate`): `private, no-store`, no tag header, no CDN
 * cache header, `Vary: Cookie`. An immutable response (a fetch answer passed through) is copied with the new headers.
 *
 * @param options - See {@link ExponentialMiddlewareOptions}.
 * @throws TypeError at once (not on the first request) when `prefix` holds characters other than letters, digits, `_ . -`.
 *
 * @example
 * ```ts
 * // routes/_middleware.ts
 * import { exponentialMiddleware } from '@exponentialcms/deno-fresh';
 *
 * export default define.middleware(exponentialMiddleware({ client, cdn: 'cloudflare' }));
 * ```
 */
export function exponentialMiddleware(options: ExponentialMiddlewareOptions): (ctx: FreshContextLike<object>) => Promise<Response> {
  const cdn = options.cdn ?? 'exponential';
  const prefix = options.prefix ?? '';
  const key = options.stateKey ?? 'exponential';
  cdnCacheTagHeaders(['ez-all'], cdn, prefix); // a bad prefix fails here, not on the first request
  return async (ctx) => {
    const cookie = readCookie(ctx.req.headers.get('Cookie'), options.previewCookie ?? PREVIEW_COOKIE);
    const preview = cookie !== undefined;
    const tags = new Set<string>();
    const state: ExponentialState = {
      async query<TData, TVariables extends Record<string, unknown>>(
        document: TypedDocument<TData, TVariables> | string,
        variables?: TVariables,
        queryOptions: { previewDocument?: string } = {},
      ): Promise<TData> {
        if (preview && cookie !== undefined && queryOptions.previewDocument !== undefined && TOKEN.test(cookie)) {
          return (await options.client.execute<TData>(queryOptions.previewDocument, { ...(variables ?? {}), token: cookie })).data;
        }
        const result = await options.client.execute<TData, TVariables>(document, variables);
        if (!preview) for (const tag of result.cacheTags) tags.add(tag);
        return result.data;
      },
      cacheTags: tags,
      preview,
    };
    (ctx.state as Record<string, unknown>)[key] = state;
    const response = await ctx.next();
    if (preview) {
      return withHeaders(response, makePrivate);
    }
    if (tags.size === 0) {
      return response;
    }
    const applyOptions: { cdn: CdnName; prefix: string; status: number; overflowCacheControl?: string } = { cdn, prefix, status: response.status };
    if (options.overflowCacheControl !== undefined) applyOptions.overflowCacheControl = options.overflowCacheControl;
    return withHeaders(response, (h) => void applyCacheTags(h, tags, applyOptions));
  };
}

/**
 * The default limit of a webhook body in bytes: 1 048 576 (1 MiB). A larger body is answered 413.
 *
 * @example
 * ```ts
 * import { DEFAULT_BODY_LIMIT, webhookHandler } from '@exponentialcms/deno-fresh';
 *
 * // allow twice the default for events of packages that carry more data
 * const handlers = webhookHandler({
 *   secret: Deno.env.get('EXPONENTIAL_WEBHOOK_SECRET') ?? 'set-me',
 *   invalidate: (tags) => cdn.purgeTags(tags),
 *   limitBytes: 2 * DEFAULT_BODY_LIMIT,
 * });
 * ```
 */
export const DEFAULT_BODY_LIMIT = 1_048_576;

function plain(status: number, text: string, extra: Record<string, string> = {}): Response {
  return new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });
}

/**
 * A handler function in the shape Fresh calls it: `(ctx) => Promise<Response>`, reading only `ctx.req`. The
 * handler helpers return objects of these (`{ POST }`, `{ GET }`) for `define.handlers()`.
 *
 * @example
 * ```ts
 * import { previewHandler, type FreshHandlerLike } from '@exponentialcms/deno-fresh';
 *
 * const GET: FreshHandlerLike = previewHandler({ client }).GET;
 * const response = await GET({ req: new Request('https://www.example.com/api/preview?token=exp1.abc&to=/news') });
 * ```
 */
export type FreshHandlerLike = (ctx: { req: Request }) => Promise<Response>;

/**
 * The handlers of the webhook route (`{ POST }`): reads the body raw (at most `limitBytes`, 1 MiB by default; 413
 * beyond), checks the signature over those bytes and the timestamp (401), drops a repeated delivery (200), hands the
 * cache tags of the event to `invalidate` and answers 204. A non-POST request is answered 405, and a request whose body
 * another middleware already read is answered 500. Every other option is the client's `WebhookReceiverOptions`.
 *
 * @param options - `secret`, `invalidate` and the other options of `createWebhookReceiver`, plus `limitBytes`.
 * @throws TypeError when `limitBytes` is not a positive integer, or the secret is empty (when the handler is built).
 *
 * @example
 * ```ts
 * // routes/api/revalidate.ts
 * import { webhookHandler } from '@exponentialcms/deno-fresh';
 *
 * export const handler = define.handlers(webhookHandler({
 *   secret: Deno.env.get('EXPONENTIAL_WEBHOOK_SECRET') ?? 'set-me',
 *   invalidate: (tags) => cdn.purgeTags(tags),
 * }));
 * ```
 */
export function webhookHandler(options: WebhookReceiverOptions & { limitBytes?: number }): { POST: FreshHandlerLike } {
  const limit = options.limitBytes ?? DEFAULT_BODY_LIMIT;
  if (!Number.isInteger(limit) || limit < 1) {
    throw new TypeError('limitBytes is a positive integer number of bytes');
  }
  const receive = createWebhookReceiver({ ...options, maxBodyBytes: limit });
  return {
    async POST(ctx) {
      const request = ctx.req;
      if (request.method !== 'POST') {
        return plain(405, 'POST only', { Allow: 'POST' });
      }
      if (request.bodyUsed) {
        return plain(500, 'the request body was read before the webhook handler');
      }
      return webhookResponse(await receive(request));
    },
  };
}


/**
 * The handlers of the preview route (`{ GET }`): `/api/preview?token=<preview token>&to=/path`. It checks the token
 * with the site, keeps it in an HttpOnly cookie and redirects (307) to a path of this site only: the client's
 * `createPreviewHandler` in the shape of `define.handlers()`.
 *
 * @param options - The client's `PreviewHandlerOptions`: `client`, `maxAgeSeconds`, `cookieName`, `secure`, `path`.
 *
 * @example
 * ```ts
 * // routes/api/preview.ts
 * import { previewHandler } from '@exponentialcms/deno-fresh';
 *
 * export const handler = define.handlers(previewHandler({ client }));
 * ```
 */
export function previewHandler(options: PreviewHandlerOptions): { GET: FreshHandlerLike } {
  const handle = createPreviewHandler(options);
  return { GET: (ctx) => handle(ctx.req) };
}

/**
 * The handlers of the route that ends a preview (`{ GET }`): drops the cookie and redirects (307) to `?to=`, a path
 * of this site only.
 *
 * @param options - `cookieName` and `path`, as given to {@link previewHandler}.
 *
 * @example
 * ```ts
 * // routes/api/preview/exit.ts
 * import { previewExitHandler } from '@exponentialcms/deno-fresh';
 *
 * export const handler = define.handlers(previewExitHandler());
 * ```
 */
export function previewExitHandler(options: { cookieName?: string; path?: string } = {}): { GET: FreshHandlerLike } {
  const handle = createPreviewExitHandler(options);
  return { GET: async (ctx) => handle(ctx.req) };
}
