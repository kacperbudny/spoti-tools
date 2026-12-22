import { describe, expect, test } from "bun:test";
import * as z from "zod";
import {
  encodeStreamEvent,
  parseStreamLine,
  readStreamEvents,
} from "@/lib/http/stream";

const eventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ping") }),
  z.object({ type: z.literal("count"), value: z.number() }),
]);

describe("encodeStreamEvent", () => {
  test("encodes an event as one newline-terminated JSON line", () => {
    const line = encodeStreamEvent({ type: "count", value: 3 });

    expect(new TextDecoder().decode(line)).toBe('{"type":"count","value":3}\n');
  });
});

describe("parseStreamLine", () => {
  test("parses a valid line with the schema", () => {
    expect(parseStreamLine(eventSchema, '{"type":"count","value":3}')).toEqual({
      type: "count",
      value: 3,
    });
  });

  test("round-trips an encoded event", () => {
    const line = encodeStreamEvent({ type: "ping" });

    expect(
      parseStreamLine(eventSchema, new TextDecoder().decode(line)),
    ).toEqual({ type: "ping" });
  });

  test("throws a SyntaxError for invalid JSON", () => {
    expect(() => parseStreamLine(eventSchema, "not json")).toThrow(SyntaxError);
  });

  test("throws a ZodError when the line does not match the schema", () => {
    expect(() => parseStreamLine(eventSchema, '{"type":"nope"}')).toThrow(
      z.ZodError,
    );
  });
});

describe("readStreamEvents", () => {
  test("reads events split across chunks", async () => {
    const bytes = new Uint8Array([
      ...encodeStreamEvent({ type: "ping" }),
      ...encodeStreamEvent({ type: "count", value: 2 }),
    ]);
    const body = bodyOf([bytes.slice(0, 5), bytes.slice(5)]);

    const events = await collect(readStreamEvents(body, eventSchema, fail));

    expect(events).toEqual([{ type: "ping" }, { type: "count", value: 2 }]);
  });

  test("throws the supplied error for a malformed line", async () => {
    const body = bodyOf([new TextEncoder().encode('{"type":"nope"}\n')]);

    await expect(
      collect(readStreamEvents(body, eventSchema, () => new Error("bad line"))),
    ).rejects.toThrow("bad line");
  });
});

function fail(): Error {
  return new Error("unexpected invalid line");
}

function bodyOf(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

async function collect<T>(events: AsyncGenerator<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const event of events) {
    out.push(event);
  }
  return out;
}
