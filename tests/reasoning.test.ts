import { describe, expect, it } from "vitest";
import type { LanguageModelV3 } from "@ai-sdk/provider";
import { createThinkStripper, hideReasoningFromModel, stripReasoningFromMessage, stripThinkBlocks } from "../src/reasoning";

describe("Qwen reasoning", () => {
  it("strips complete think blocks from a finished reply", () => {
    expect(stripThinkBlocks("<think>plano interno</think>Olá! Eu sou a Íris.")).toBe("Olá! Eu sou a Íris.");
    expect(stripThinkBlocks("<thinking>x</thinking>Oi")).toBe("Oi");
    expect(stripThinkBlocks("<think>İ</think>Olá")).toBe("Olá");
  });

  it("keeps visitor-facing text after a think block that contains İ", () => {
    const stripper = createThinkStripper();
    expect(stripper.push("<think>İ</think>Olá") + stripper.flush()).toBe("Olá");
  });

  it("strips think tags split across stream deltas", () => {
    const stripper = createThinkStripper();
    const visible = ["<thi", "nk>segredo", " interno</th", "ink>Olá", "!"].map((delta) => stripper.push(delta)).join("") + stripper.flush();
    expect(visible).toBe("Olá!");
  });

  it("drops reasoning parts from generate results", async () => {
    const model: LanguageModelV3 = {
      specificationVersion: "v3",
      provider: "test",
      modelId: "qwen",
      supportedUrls: {},
      doGenerate: async () =>
        ({
          content: [
            { type: "reasoning", text: "não mostrar" },
            { type: "text", text: "<think>oculto</think>Resposta visível" },
          ],
          finishReason: { unified: "stop", raw: "stop" },
          usage: {},
          warnings: [],
        }) as never,
      doStream: async () => {
        throw new Error("unused");
      },
    };
    const result = await hideReasoningFromModel(model).doGenerate({ prompt: [] } as never);
    expect(result.content).toEqual([{ type: "text", text: "Resposta visível" }]);
  });

  it("drops reasoning parts from a stream and keeps the answer", async () => {
    const model: LanguageModelV3 = {
      specificationVersion: "v3",
      provider: "test",
      modelId: "qwen",
      supportedUrls: {},
      doGenerate: async () => {
        throw new Error("unused");
      },
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            controller.enqueue({ type: "reasoning-start", id: "r1" });
            controller.enqueue({ type: "reasoning-delta", id: "r1", delta: "vou pensar" });
            controller.enqueue({ type: "reasoning-end", id: "r1" });
            controller.enqueue({ type: "text-start", id: "t1" });
            controller.enqueue({ type: "text-delta", id: "t1", delta: "<think>x</think>Oi" });
            controller.enqueue({ type: "text-end", id: "t1" });
            controller.close();
          },
        }),
      }),
    };
    const { stream } = await hideReasoningFromModel(model).doStream({ prompt: [] } as never);
    const parts: { type: string; delta?: string }[] = [];
    for await (const part of stream) parts.push(part);
    expect(parts.filter((part) => part.type.startsWith("reasoning"))).toEqual([]);
    expect(parts.filter((part) => part.type === "text-delta").map((part) => part.delta).join("")).toBe("Oi");
  });

  it("removes reasoning from a persisted UI message", () => {
    const cleaned = stripReasoningFromMessage({
      id: "m1",
      role: "assistant",
      parts: [
        { type: "reasoning", text: "interno" },
        { type: "text", text: "<think>x</think>Olá" },
      ],
    });
    expect(cleaned.parts).toEqual([{ type: "text", text: "Olá" }]);
  });
});
