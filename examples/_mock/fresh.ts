/**
 * A stand-in for what Fresh 2 does around a route, for the examples: it builds the context (`req`, `state`,
 * `params`, `next()`), runs the middleware, and the middleware's `next()` runs the route handler. Fresh is not
 * installed in this repository; a real app gets the same calls from Fresh itself.
 */
import type { ExponentialState, FreshContextLike } from '@exponentialcms/deno-fresh';

export interface RouteContext<State> extends FreshContextLike<State> {
  params: Record<string, string>;
}

export type Middleware = (ctx: FreshContextLike<object>) => Promise<Response>;
export type Route<State> = (ctx: RouteContext<State>) => Response | Promise<Response>;

/** Runs a request through the middlewares (outermost first) and then the route, as Fresh's router does. */
export async function serve<State extends object = { exponential: ExponentialState }>(
  request: Request,
  middlewares: Middleware[],
  route: Route<State>,
  params: Record<string, string> = {},
): Promise<Response> {
  const state = {} as State;
  const run = async (index: number): Promise<Response> => {
    const ctx: RouteContext<State> = { req: request, state, params, next: () => run(index + 1) };
    const middleware = middlewares[index];
    return middleware ? middleware(ctx) : route(ctx);
  };
  return run(0);
}

/** A page response the way a Fresh page with a CDN-friendly Cache-Control would answer. */
export function html(body: string, init: ResponseInit = {}): Response {
  return new Response(body, {
    ...init,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, s-maxage=300', ...(init.headers as Record<string, string> | undefined) },
  });
}
