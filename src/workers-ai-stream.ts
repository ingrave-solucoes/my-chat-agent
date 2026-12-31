/* Workers AI (and the AI Gateway in front of it) can stream each SSE event with the same
   piece twice: native `response` / top-level `tool_calls` AND OpenAI-style
   `choices[0].delta`. workers-ai-provider 3.x reads both, so the visitor sees
   "OlOláá" and tool arguments become invalid JSON. When an event already carries
   `choices`, drop the duplicated native fields and keep a single copy. */

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Native-only events (no `choices`) pass through. Dual-format events keep the OpenAI fields. */
export function normalizeWorkersAIChunk(chunk: unknown): unknown {
  if (!isObject(chunk) || !Array.isArray(chunk.choices)) return chunk;
  const { response: _response, tool_calls: _toolCalls, ...rest } = chunk;
  return rest;
}

function rewriteSseEvent(event: string): string {
  return event
    .split(/\r\n|\n|\r/)
    .map((line) => {
      if (!line.startsWith("data:")) return line;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") return line;
      try {
        return `data: ${JSON.stringify(normalizeWorkersAIChunk(JSON.parse(data)))}`;
      } catch {
        return line;
      }
    })
    .join("\n");
}

/** Index and length of the blank line that ends an SSE event (`\n\n`, `\r\n\r\n` or `\r\r`). */
function findEventBoundary(buffer: string): { index: number; length: number } | null {
  const candidates = [
    { token: "\r\n\r\n", length: 4 },
    { token: "\n\n", length: 2 },
    { token: "\r\r", length: 2 },
  ];
  let best: { index: number; length: number } | null = null;
  for (const candidate of candidates) {
    const index = buffer.indexOf(candidate.token);
    if (index === -1) continue;
    if (!best || index < best.index || (index === best.index && candidate.length > best.length)) {
      best = { index, length: candidate.length };
    }
  }
  return best;
}

/** Rewrites a Workers AI SSE byte stream, including events split across chunks and CRLF. */
export function normalizeWorkersAIStream(stream: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";

  const emit = (controller: TransformStreamDefaultController<Uint8Array>, event: string, ending: string) => {
    controller.enqueue(encoder.encode(rewriteSseEvent(event) + ending));
  };

  return stream.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(bytes, controller) {
        buffer += decoder.decode(bytes, { stream: true });
        for (;;) {
          const boundary = findEventBoundary(buffer);
          if (!boundary) break;
          const event = buffer.slice(0, boundary.index);
          const ending = buffer.slice(boundary.index, boundary.index + boundary.length);
          buffer = buffer.slice(boundary.index + boundary.length);
          emit(controller, event, ending);
        }
      },
      flush(controller) {
        buffer += decoder.decode();
        if (buffer) emit(controller, buffer, "");
      },
    })
  );
}

/** Wraps the Workers AI binding so streamed `run()` results go through the normalizer. */
export function withNormalizedWorkersAIStream<T extends { run: (...args: never[]) => unknown }>(binding: T): T {
  return new Proxy(binding, {
    get(target, prop) {
      if (prop !== "run") {
        const value = Reflect.get(target, prop, target);
        return typeof value === "function" ? value.bind(target) : value;
      }
      return async (model: unknown, inputs: unknown, options: unknown) => {
        const result = await (target.run as (model: unknown, inputs: unknown, options: unknown) => Promise<unknown>)(model, inputs, options);
        const streaming = Boolean(inputs && typeof inputs === "object" && (inputs as { stream?: boolean }).stream);
        if (!streaming) return result;
        if (result instanceof ReadableStream) return normalizeWorkersAIStream(result);
        if (result instanceof Response && result.body) return normalizeWorkersAIStream(result.body);
        return result;
      };
    },
  });
}
