import { describe, expect, test } from "bun:test";
import * as z from "zod";
import { encodeStreamEvent, parseStreamLine } from "@/lib/http/stream";

const eventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ping") }),
  z.object({ type: z.literal("count"), value: z.number() }),
]);

describe("stream", () => {
  test("round-trips a line through encode and parse", () => {
    const line = encodeStreamEvent({ type: "count", value: 3 });
    expect(
      parseStreamLine(eventSchema, new TextDecoder().decode(line)),
    ).toEqual({ type: "count", value: 3 });
  });
});
