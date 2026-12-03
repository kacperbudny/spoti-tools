import type * as z from "zod";

export function encodeStreamEvent<T>(event: T): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(event)}\n`);
}

export function parseStreamLine<T extends z.ZodType>(
  schema: T,
  line: string,
): z.infer<T> {
  return schema.parse(JSON.parse(line));
}
