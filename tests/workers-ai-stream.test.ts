import { describe, expect, it } from "vitest";
import { jsonSchema, streamText } from "ai";
import { createWorkersAI } from "workers-ai-provider";
import { normalizeWorkersAIChunk, normalizeWorkersAIStream, withNormalizedWorkersAIStream } from "../src/workers-ai-stream";

/** Chunks copied from AI Gateway log 01a2cd05-90bf-77b1-bb57-abf2142abc06 (session "Oi"). */
const textChunks = [
  { choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }], response: "", tool_calls: [] },
  { choices: [{ index: 0, delta: { content: "Ol" }, finish_reason: null }], response: "Ol", tool_calls: [] },
  { choices: [{ index: 0, delta: { content: "á" }, finish_reason: null }], response: "á", tool_calls: [] },
  { choices: [{ index: 0, delta: { content: "!" }, finish_reason: null }], response: "!", tool_calls: [] },
  { choices: [{ index: 0, delta: { content: " Eu" }, finish_reason: null }], response: " Eu", tool_calls: [] },
  { choices: [{ index: 0, delta: { content: " sou" }, finish_reason: null }], response: " sou", tool_calls: [] },
  { choices: [{ index: 0, delta: { content: " a" }, finish_reason: null }], response: " a", tool_calls: [] },
  { choices: [{ index: 0, delta: { content: " Í" }, finish_reason: null }], response: " Í", tool_calls: [] },
  { choices: [{ index: 0, delta: { content: "ris" }, finish_reason: null }], response: "ris", tool_calls: [] },
  { choices: [{ index: 0, delta: { content: "?" }, finish_reason: null }], response: "?", tool_calls: [] },
  { choices: [{ index: 0, delta: { content: "" }, finish_reason: "stop" }], response: "", tool_calls: [] },
];

/** Tool-call chunks copied from log 01a2cd05-8fcc-73fe-8642-33fe34129903. */
const toolChunks = [
  { choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }], response: "", tool_calls: [] },
  {
    choices: [{ index: 0, delta: { tool_calls: [{ id: "chatcmpl-tool-87ce3eef031eab7e", type: "function", index: 0, function: { name: "buscar_conhecimento" } }] }, finish_reason: null }],
    tool_calls: [{ name: "buscar_conhecimento" }],
  },
  { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: '{"consulta": "' } }] }, finish_reason: null }], tool_calls: [{ arguments: '{"consulta": "' }] },
  { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: "O" } }] }, finish_reason: null }], tool_calls: [{ arguments: "O" }] },
  { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: " que" } }] }, finish_reason: null }], tool_calls: [{ arguments: " que" }] },
  { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: " a" } }] }, finish_reason: null }], tool_calls: [{ arguments: " a" }] },
  { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: " In" } }] }, finish_reason: null }], tool_calls: [{ arguments: " In" }] },
  { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: 'grave"}' } }] }, finish_reason: null }], tool_calls: [{ arguments: 'grave"}' }] },
  { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: "" } }] }, finish_reason: "tool_calls" }], tool_calls: [{ arguments: "" }] },
];

function sse(chunks: unknown[], newline: "\n" | "\r\n" = "\n") {
  const events = chunks.map((chunk) => `data: ${JSON.stringify({ id: "chatcmpl-x", object: "chat.completion.chunk", model: "@cf/meta/llama-3.3-70b-json", ...(chunk as object) })}`);
  return events.join(`${newline}${newline}`) + `${newline}${newline}data: [DONE]${newline}${newline}`;
}

function bytesOf(text: string) {
  return new TextEncoder().encode(text);
}

function streamFromBytes(chunks: Uint8Array[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

async function readAll(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) parts.push(value);
  }
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return new TextDecoder().decode(out);
}

async function collect(binding: { run: () => Promise<ReadableStream<Uint8Array>> }, mode: "text" | "tools") {
  const workersai = createWorkersAI({ binding: binding as never });
  const model = workersai("@cf/meta/llama-3.3-70b-instruct-fp8-fast");
  const tools =
    mode === "tools"
      ? {
          buscar_conhecimento: {
            description: "busca",
            inputSchema: jsonSchema({ type: "object", properties: { consulta: { type: "string" } }, required: ["consulta"] }),
            execute: async (input: { consulta: string }) => ({ ok: true, input }),
          },
        }
      : undefined;
  const result = streamText({ model, prompt: "Oi", tools });
  const deltas: string[] = [];
  const toolInputs: unknown[] = [];
  for await (const part of result.fullStream) {
    if (part.type === "text-delta") deltas.push(part.text);
    if (part.type === "tool-call") toolInputs.push(part.input);
    if (part.type === "tool-error") toolInputs.push({ error: String(part.error), input: part.input });
  }
  return { deltas, joined: deltas.join(""), toolInputs };
}

describe("Workers AI SSE normalization", () => {
  it("drops native fields when the OpenAI-style choices are present", () => {
    expect(normalizeWorkersAIChunk({ choices: [{ delta: { content: "Ol" } }], response: "Ol", tool_calls: [] })).toEqual({
      choices: [{ delta: { content: "Ol" } }],
    });
  });

  it("leaves native-only events untouched", () => {
    const native = { response: "Olá", tool_calls: [] };
    expect(normalizeWorkersAIChunk(native)).toBe(native);
  });

  it("rewrites CRLF events and events split across byte chunks, including UTF-8", async () => {
    const payload = sse(textChunks, "\r\n");
    const bytes = bytesOf(payload);
    const splitAt = [...bytes].findIndex((byte, index) => byte === 0xc3 && bytes[index + 1] === 0xa1);
    expect(splitAt).toBeGreaterThan(0);
    const pieces = [bytes.slice(0, 7), bytes.slice(7, splitAt + 1), bytes.slice(splitAt + 1, splitAt + 9), bytes.slice(splitAt + 9)];
    const rewritten = await readAll(normalizeWorkersAIStream(streamFromBytes(pieces)));
    expect(rewritten).toContain('"content":"á"');
    expect(rewritten).not.toMatch(/"response"\s*:/);
    expect(rewritten).toContain("data: [DONE]");
  });

  it("produces clean text for the duplicated Workers AI greeting", async () => {
    const body = streamFromBytes([bytesOf(sse(textChunks))]);
    const duplicated = await collect({ run: async () => body }, "text");
    expect(duplicated.joined).toBe("OlOláá!! Eu Eu sou sou a a Í Írisris??");

    const fixed = await collect(
      {
        run: async () => normalizeWorkersAIStream(streamFromBytes([bytesOf(sse(textChunks))])),
      },
      "text"
    );
    expect(fixed.joined).toBe("Olá! Eu sou a Íris?");
    expect(fixed.deltas).toEqual(["Ol", "á", "!", " Eu", " sou", " a", " Í", "ris", "?"]);
  });

  it("produces valid tool arguments instead of duplicated JSON fragments", async () => {
    const duplicated = await collect({ run: async () => streamFromBytes([bytesOf(sse(toolChunks))]) }, "tools");
    expect(duplicated.toolInputs.some((item) => typeof item === "object" && item !== null && "error" in item)).toBe(true);

    const binding = withNormalizedWorkersAIStream({
      run: async (_model: unknown, inputs: { stream?: boolean }) => {
        expect(inputs.stream).toBe(true);
        return streamFromBytes([bytesOf(sse(toolChunks, "\r\n"))]);
      },
    });
    const fixed = await collect(binding as never, "tools");
    expect(fixed.toolInputs).toEqual([{ consulta: "O que a Ingrave" }]);
  });

  it("still reads a native-only stream that has no choices", async () => {
    const native = [{ response: "Oi" }, { response: "!" }];
    const result = await collect({ run: async () => normalizeWorkersAIStream(streamFromBytes([bytesOf(sse(native))])) }, "text");
    expect(result.joined).toBe("Oi!");
  });
});
