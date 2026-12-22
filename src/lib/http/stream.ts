import * as z from "zod";

export function encodeStreamEvent<T>(event: T): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(event)}\n`);
}

export function parseStreamLine<T extends z.ZodType>(
  schema: T,
  line: string,
): z.infer<T> {
  return schema.parse(JSON.parse(line));
}

/**
 * Reads a newline-delimited JSON response body and yields each line parsed
 * with `schema`. A malformed line throws the error from `invalidLineError`.
 */
export async function* readStreamEvents<T extends z.ZodType>(
  body: ReadableStream<Uint8Array>,
  schema: T,
  invalidLineError: () => Error,
): AsyncGenerator<z.infer<T>> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });

    while (true) {
      const newlineIndex = buffer.indexOf("\n");
      if (newlineIndex === -1) {
        break;
      }

      const line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);

      if (!line) {
        continue;
      }

      try {
        yield parseStreamLine(schema, line);
      } catch (error) {
        if (error instanceof z.ZodError || error instanceof SyntaxError) {
          throw invalidLineError();
        }

        throw error;
      }
    }
  }
}
