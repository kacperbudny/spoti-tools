import { describe, expect, test } from "bun:test";
import * as z from "zod";
import { SessionDeadError } from "@/lib/auth/errors";
import { apiRoute, apiStreamRoute } from "@/lib/http/api-route";
import { readStreamEvents } from "@/lib/http/stream";
import { SpotifyClientError } from "@/lib/spotify/client";

const bodySchema = z.object(
  {
    name: z.string({ error: "Enter a name." }).trim().min(1, "Enter a name."),
  },
  { error: "Enter a name." },
);

const querySchema = z.object({
  q: z.string({ error: "Enter a query." }).trim().min(1, "Enter a query."),
});

const streamEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("progress"), loaded: z.number() }),
  z.object({ type: z.literal("done") }),
  z.object({ type: z.literal("error"), message: z.string() }),
  z.object({ type: z.literal("session-dead") }),
]);

describe("apiRoute", () => {
  test("returns handler JSON with private no-store caching", async () => {
    const GET = apiRoute(async () => ({ ok: true }));

    const response = await GET(new Request("http://localhost/api/example"));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ ok: true });
  });

  test("parses a JSON body with the schema", async () => {
    const POST = apiRoute(async ({ body }) => ({ name: body.name }), {
      body: bodySchema,
    });

    const response = await POST(
      jsonRequest("http://localhost/api/example", { name: "  Ada  " }),
    );

    expect(await response.json()).toEqual({ name: "Ada" });
  });

  test("returns the default Zod message when the schema has none", async () => {
    const POST = apiRoute(async ({ body }) => body, {
      body: z.object({ name: z.string() }),
    });

    const response = await POST(
      jsonRequest("http://localhost/api/example", { name: 1 }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      message: "Invalid input: expected string, received number",
    });
  });

  test("returns the schema message when the body does not match", async () => {
    const POST = apiRoute(async ({ body }) => body, {
      body: bodySchema,
    });

    const response = await POST(
      jsonRequest("http://localhost/api/example", { name: "" }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ message: "Enter a name." });
  });

  test("treats invalid JSON as an invalid body", async () => {
    const POST = apiRoute(async ({ body }) => body, {
      body: bodySchema,
    });

    const response = await POST(
      new Request("http://localhost/api/example", {
        method: "POST",
        body: "not-json",
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ message: "Enter a name." });
  });

  test("parses search params with the schema", async () => {
    const GET = apiRoute(async ({ query }) => ({ q: query.q }), {
      query: querySchema,
    });

    const response = await GET(
      new Request("http://localhost/api/example?q=boards"),
    );

    expect(await response.json()).toEqual({ q: "boards" });
  });

  test("returns the schema message when search params do not match", async () => {
    const GET = apiRoute(async ({ query }) => query, {
      query: querySchema,
    });

    const response = await GET(new Request("http://localhost/api/example"));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ message: "Enter a query." });
  });

  test("maps SessionDeadError to 401", async () => {
    const GET = apiRoute(async () => {
      throw new SessionDeadError();
    });

    const response = await GET(new Request("http://localhost/api/example"));

    expect(response.status).toBe(401);
    expect(await response.text()).toBe("");
  });

  test("maps SpotifyClientError to 502", async () => {
    const GET = apiRoute(async () => {
      throw new SpotifyClientError();
    });

    const response = await GET(new Request("http://localhost/api/example"));

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      message: "Spotify failed. Try again.",
    });
  });

  test("lets mapError handle a route-specific error", async () => {
    const GET = apiRoute(
      async () => {
        throw new Error("nope");
      },
      {
        mapError: (error) =>
          error instanceof Error
            ? Response.json({ message: error.message }, { status: 409 })
            : undefined,
      },
    );

    const response = await GET(new Request("http://localhost/api/example"));

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ message: "nope" });
  });

  test("rethrows unknown errors", async () => {
    const GET = apiRoute(async () => {
      throw new Error("boom");
    });

    await expect(
      GET(new Request("http://localhost/api/example")),
    ).rejects.toThrow("boom");
  });

  test("passes through a Response returned by the handler", async () => {
    const GET = apiRoute(async () => new Response(null, { status: 204 }));

    const response = await GET(new Request("http://localhost/api/example"));

    expect(response.status).toBe(204);
  });
});

describe("apiStreamRoute", () => {
  test("validates the body before opening the stream", async () => {
    const POST = apiStreamRoute(
      async ({ send }) => {
        send({ type: "done" });
      },
      {
        event: streamEventSchema,
        body: bodySchema,
      },
    );

    const response = await POST(
      jsonRequest("http://localhost/api/example", { name: "" }),
    );

    expect(response.status).toBe(400);
    expect(response.headers.get("Content-Type")).toBe("application/json");
    expect(await response.json()).toEqual({ message: "Enter a name." });
  });

  test("streams handler events as NDJSON", async () => {
    const GET = apiStreamRoute(
      async ({ send }) => {
        send({ type: "progress", loaded: 2 });
        send({ type: "done" });
      },
      { event: streamEventSchema },
    );

    const response = await GET(new Request("http://localhost/api/example"));

    expect(response.headers.get("Content-Type")).toBe("application/x-ndjson");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await readEvents(response)).toEqual([
      { type: "progress", loaded: 2 },
      { type: "done" },
    ]);
  });

  test("maps SessionDeadError to a session-dead event", async () => {
    const GET = apiStreamRoute(
      async () => {
        throw new SessionDeadError();
      },
      { event: streamEventSchema },
    );

    const response = await GET(new Request("http://localhost/api/example"));

    expect(await readEvents(response)).toEqual([{ type: "session-dead" }]);
  });

  test("maps SpotifyClientError to an error event", async () => {
    const GET = apiStreamRoute(
      async () => {
        throw new SpotifyClientError();
      },
      { event: streamEventSchema },
    );

    const response = await GET(new Request("http://localhost/api/example"));

    expect(await readEvents(response)).toEqual([
      { type: "error", message: "Spotify failed. Try again." },
    ]);
  });

  test("lets mapError emit a route-specific stream event", async () => {
    const GET = apiStreamRoute(
      async () => {
        throw new Error("nope");
      },
      {
        event: streamEventSchema,
        mapError: (error) =>
          error instanceof Error
            ? { type: "error", message: error.message }
            : undefined,
      },
    );

    const response = await GET(new Request("http://localhost/api/example"));

    expect(await readEvents(response)).toEqual([
      { type: "error", message: "nope" },
    ]);
  });
});

function jsonRequest(url: string, body: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function readEvents(response: Response) {
  if (!response.body) {
    throw new Error("missing body");
  }

  const events = [];
  for await (const event of readStreamEvents(
    response.body,
    streamEventSchema,
    () => new Error("bad line"),
  )) {
    events.push(event);
  }
  return events;
}
