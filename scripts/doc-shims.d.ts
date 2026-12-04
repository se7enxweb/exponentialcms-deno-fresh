// Declarations for the documentation's code blocks of what Fresh 2 and Deno provide at run time. Fresh is not a
// dependency of this package (its types are structural), so the blocks compile against these minimal shapes. They
// follow Fresh 2's documented API (createDefine, define.middleware, define.handlers, page) as far as the blocks use it.

declare module 'fresh' {
  export interface FreshContext<State = unknown> {
    req: Request;
    url: URL;
    params: Record<string, string>;
    state: State;
    next(): Promise<Response>;
  }
  export interface PageResponse<T> {
    data: T;
    headers?: HeadersInit;
    status?: number;
  }
  export function page<T>(data?: T, options?: { headers?: HeadersInit; status?: number }): PageResponse<T>;
  export type Middleware<State> = (ctx: FreshContext<State>) => Response | Promise<Response>;
  export type HandlerFn<State> = (ctx: FreshContext<State>) => Response | PageResponse<unknown> | Promise<Response | PageResponse<unknown>>;
  export type Method = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS';
  export interface Define<State> {
    middleware(middleware: Middleware<State>): Middleware<State>;
    handlers<H extends Partial<Record<Method, HandlerFn<State>>>>(handlers: H): H;
  }
  export function createDefine<State>(): Define<State>;
  export class App<State> {
    use(middleware: Middleware<State>): this;
    fsRoutes(): this;
    listen(): Promise<void>;
  }
}

// Deno's global namespace, as far as the blocks use it. (This file is a script, not a module, so both declarations
// above and below are global.)
declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Response | Promise<Response>): unknown;
};
