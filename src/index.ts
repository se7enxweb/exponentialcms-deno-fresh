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

/** What the helpers read of Fresh's context (FreshContext of Fresh 2). */
export interface FreshContextLike<State = Record<string, unknown>> {
  req: Request;
  state: State;
  next(): Promise<Response>;
}

/** What the middleware puts on ctx.state (under `exponential` by default). */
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
 * The middleware: puts `query` (and the collected `cacheTags`, `preview`) on ctx.state, runs the route with
 * ctx.next(), then writes the purge tags of every answer on the response by the rules of applyCacheTags: joined with
 * tags the route set, none on a private response, a response that sets a cookie (made private) or a non-2xx
 * response, and no-store when they do not fit into one header. A request with the preview cookie gets a private
 * response (makePrivate): private, no-store, no tag header, no CDN cache header, Vary: Cookie.
 *
 *   // routes/_middleware.ts
 *   export default define.middleware(exponentialMiddleware({ client, cdn: 'cloudflare' }));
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

/** The default limit of a webhook body: 1 MB. */
export const DEFAULT_BODY_LIMIT = 1_048_576;

function plain(status: number, text: string, extra: Record<string, string> = {}): Response {
  return new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });
}

/** A handler function of Fresh: (ctx) => Response. */
export type FreshHandlerLike = (ctx: { req: Request }) => Promise<Response>;

/**
 * The handlers of the webhook route ({ POST }): reads the body raw (at most `limitBytes`, 1 MB by default, checked
 * when the handler is built; 413 beyond), checks the signature over those bytes and hands the cache tags of the event
 * to `invalidate`; 204 once done, 401 for a forged or stale event.
 *
 *   // routes/api/revalidate.ts
 *   export const handler = define.handlers(webhookHandler({
 *     secret: Deno.env.get('EXPONENTIAL_WEBHOOK_SECRET')!,
 *     invalidate: (tags) => cdn.purgeTags(tags),
 *   }));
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
 * The handlers of the preview route ({ GET }): /api/preview?token=<preview token>&to=/path. It checks the token with
 * the site, keeps it in an HttpOnly cookie and redirects to a path of this site only.
 *
 *   // routes/api/preview.ts
 *   export const handler = define.handlers(previewHandler({ client }));
 */
export function previewHandler(options: PreviewHandlerOptions): { GET: FreshHandlerLike } {
  const handle = createPreviewHandler(options);
  return { GET: (ctx) => handle(ctx.req) };
}

/**
 * The handlers of the route that ends a preview ({ GET }): drops the cookie and redirects to a path of this site.
 *
 *   // routes/api/preview/exit.ts
 *   export const handler = define.handlers(previewExitHandler());
 */
export function previewExitHandler(options: { cookieName?: string; path?: string } = {}): { GET: FreshHandlerLike } {
  const handle = createPreviewExitHandler(options);
  return { GET: async (ctx) => handle(ctx.req) };
}
