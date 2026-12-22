import type * as z from "zod";
import { SessionDeadError } from "@/lib/auth/errors";
import { encodeStreamEvent } from "@/lib/http/stream";
import { SpotifyClientError, spotifyClientMessage } from "@/lib/spotify/client";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
} as const;

const STREAM_HEADERS = {
  "Content-Type": "application/x-ndjson",
  "Cache-Control": "private, no-store",
} as const;

type AnySchema = z.ZodType;

type InferSchema<T> = T extends z.ZodType ? z.infer<T> : undefined;

export type ApiRouteContext<
  TBody extends AnySchema | undefined = undefined,
  TQuery extends AnySchema | undefined = undefined,
> = {
  request: Request;
  body: InferSchema<TBody>;
  query: InferSchema<TQuery>;
};

type ApiRouteValidation<
  TBody extends AnySchema | undefined,
  TQuery extends AnySchema | undefined,
> = {
  body?: TBody;
  query?: TQuery;
};

export type ApiRouteOptions<
  TBody extends AnySchema | undefined = undefined,
  TQuery extends AnySchema | undefined = undefined,
> = ApiRouteValidation<TBody, TQuery> & {
  mapError?: (error: unknown) => Response | undefined;
};

export type ApiStreamRouteOptions<
  TEventSchema extends AnySchema,
  TBody extends AnySchema | undefined = undefined,
  TQuery extends AnySchema | undefined = undefined,
> = ApiRouteValidation<TBody, TQuery> & {
  event: TEventSchema;
  mapError?: (error: unknown) => unknown;
};

type ApiRouteHandler<
  TBody extends AnySchema | undefined,
  TQuery extends AnySchema | undefined,
  TResult,
> = (
  context: ApiRouteContext<TBody, TQuery>,
) => TResult | Response | Promise<TResult | Response>;

type ApiStreamRouteHandler<
  TEvent,
  TBody extends AnySchema | undefined,
  TQuery extends AnySchema | undefined,
> = (
  context: ApiRouteContext<TBody, TQuery> & {
    send: (event: TEvent) => void;
  },
) => void | Promise<void>;

export function apiRoute<
  TResult,
  TBody extends AnySchema | undefined = undefined,
  TQuery extends AnySchema | undefined = undefined,
>(
  handler: ApiRouteHandler<TBody, TQuery, TResult>,
  options: ApiRouteOptions<TBody, TQuery> = {},
): (request: Request) => Promise<Response> {
  return async (request) => {
    const parsed = await parseApiRouteRequest(request, options);
    if (!parsed.ok) {
      return parsed.response;
    }

    try {
      const result = await handler({
        request,
        body: parsed.body as InferSchema<TBody>,
        query: parsed.query as InferSchema<TQuery>,
      });

      if (result instanceof Response) {
        return result;
      }

      return Response.json(result, { headers: NO_STORE_HEADERS });
    } catch (error) {
      const mapped = options.mapError?.(error);
      if (mapped) {
        return mapped;
      }

      const common = jsonErrorResponse(error);
      if (common) {
        return common;
      }

      throw error;
    }
  };
}

export function apiStreamRoute<
  TEventSchema extends AnySchema,
  TBody extends AnySchema | undefined = undefined,
  TQuery extends AnySchema | undefined = undefined,
>(
  handler: ApiStreamRouteHandler<z.infer<TEventSchema>, TBody, TQuery>,
  options: ApiStreamRouteOptions<TEventSchema, TBody, TQuery>,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const parsed = await parseApiRouteRequest(request, options);
    if (!parsed.ok) {
      return parsed.response;
    }

    let open = true;

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        // The client may disconnect mid-stream. Once it does, stop writing
        // but let the handler finish so in-flight work is not abandoned.
        const send = (event: z.infer<TEventSchema>) => {
          if (!open) {
            return;
          }

          try {
            controller.enqueue(encodeStreamEvent(event));
          } catch {
            open = false;
          }
        };

        try {
          await handler({
            request,
            body: parsed.body as InferSchema<TBody>,
            query: parsed.query as InferSchema<TQuery>,
            send,
          });
        } catch (error) {
          const mapped = mappedStreamErrorEvent(error, options);
          if (mapped !== undefined) {
            send(mapped);
          } else {
            throw error;
          }
        }

        if (open) {
          try {
            controller.close();
          } catch {
            open = false;
          }
        }
      },
      cancel() {
        open = false;
      },
    });

    return new Response(stream, { headers: STREAM_HEADERS });
  };
}

async function parseApiRouteRequest(
  request: Request,
  options: ApiRouteValidation<AnySchema | undefined, AnySchema | undefined>,
): Promise<
  | { ok: true; body: unknown; query: unknown }
  | { ok: false; response: Response }
> {
  let body: unknown;
  let query: unknown;

  if (options.body) {
    const json: unknown = await request.json().catch(() => null);
    const parsed = options.body.safeParse(json);
    if (!parsed.success) {
      return { ok: false, response: invalidRequestResponse(parsed.error) };
    }
    body = parsed.data;
  }

  if (options.query) {
    const raw = Object.fromEntries(new URL(request.url).searchParams);
    const parsed = options.query.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, response: invalidRequestResponse(parsed.error) };
    }
    query = parsed.data;
  }

  return { ok: true, body, query };
}

function invalidRequestResponse(error: z.ZodError): Response {
  return Response.json(
    { message: error.issues[0]?.message ?? "Invalid request." },
    { status: 400 },
  );
}

function jsonErrorResponse(error: unknown): Response | undefined {
  if (error instanceof SessionDeadError) {
    return new Response(null, { status: 401 });
  }

  if (error instanceof SpotifyClientError) {
    return Response.json(
      { message: spotifyClientMessage(error) },
      { status: 502 },
    );
  }

  return undefined;
}

function mappedStreamErrorEvent<
  TEventSchema extends AnySchema,
  TBody extends AnySchema | undefined,
  TQuery extends AnySchema | undefined,
>(
  error: unknown,
  options: ApiStreamRouteOptions<TEventSchema, TBody, TQuery>,
): z.infer<TEventSchema> | undefined {
  const mapped = options.mapError?.(error);
  if (mapped !== undefined) {
    return parseStreamEvent(options.event, mapped);
  }

  return defaultStreamErrorEvent(error, options.event);
}

function defaultStreamErrorEvent<TEventSchema extends AnySchema>(
  error: unknown,
  eventSchema: TEventSchema,
): z.infer<TEventSchema> | undefined {
  if (error instanceof SessionDeadError) {
    return parseStreamEvent(eventSchema, { type: "session-dead" });
  }

  if (error instanceof SpotifyClientError) {
    return parseStreamEvent(eventSchema, {
      type: "error",
      message: spotifyClientMessage(error),
    });
  }

  return undefined;
}

function parseStreamEvent<TEventSchema extends AnySchema>(
  schema: TEventSchema,
  event: unknown,
): z.infer<TEventSchema> | undefined {
  const parsed = schema.safeParse(event);
  return parsed.success ? parsed.data : undefined;
}
