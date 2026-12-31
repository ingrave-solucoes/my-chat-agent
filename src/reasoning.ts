/* Qwen (and other thinking models on the Ollama OpenAI-compatible API) may emit
   reasoning as `delta.reasoning` / `reasoning_content` or as `<think>` blocks inside
   `content`. The visitor must never see that text. */

import type { LanguageModelV3, LanguageModelV3StreamPart } from "@ai-sdk/provider";
import type { UIMessage } from "ai";

const OPEN_TAGS = ["<think>", "<thinking>"];
const CLOSE_TAGS = ["</think>", "</thinking>"];

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Longest suffix of `text` that is a proper prefix of any tag, compared on the original string. */
function danglingPrefix(text: string, tags: string[]): number {
  let longest = 0;
  for (const tag of tags) {
    const max = Math.min(tag.length - 1, text.length);
    for (let size = max; size > longest; size--) {
      if (tag.toLowerCase().startsWith(text.slice(-size).toLowerCase()) && text.slice(-size).toLowerCase().length === size) {
        longest = size;
        break;
      }
    }
  }
  return longest;
}

function indexOfTag(text: string, tags: string[]): { index: number; length: number } | null {
  let best: { index: number; length: number } | null = null;
  for (const tag of tags) {
    const match = new RegExp(escapeRegExp(tag), "i").exec(text);
    if (!match) continue;
    if (!best || match.index < best.index) best = { index: match.index, length: match[0].length };
  }
  return best;
}

/** Removes complete `<think>` / `<thinking>` blocks from a finished string. */
export function stripThinkBlocks(text: string): string {
  return text.replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, "").replace(/<\/?think(?:ing)?>/gi, "");
}

/** Streaming stripper: tags may be split across deltas. Incomplete trailing prefixes stay buffered. */
export function createThinkStripper() {
  let pending = "";
  let inThink = false;

  const take = (flush: boolean): string => {
    let visible = "";
    for (;;) {
      if (inThink) {
        const close = indexOfTag(pending, CLOSE_TAGS);
        if (!close) {
          if (flush) pending = "";
          else pending = pending.slice(pending.length - danglingPrefix(pending, CLOSE_TAGS));
          return visible;
        }
        pending = pending.slice(close.index + close.length);
        inThink = false;
        continue;
      }
      const open = indexOfTag(pending, OPEN_TAGS);
      if (!open) {
        const keep = flush ? 0 : danglingPrefix(pending, OPEN_TAGS);
        visible += pending.slice(0, pending.length - keep);
        pending = pending.slice(pending.length - keep);
        return visible;
      }
      visible += pending.slice(0, open.index);
      pending = pending.slice(open.index + open.length);
      inThink = true;
    }
  };

  return {
    push(delta: string) {
      pending += delta;
      return take(false);
    },
    flush() {
      return take(true);
    },
  };
}

function stripReasoningStream(stream: ReadableStream<LanguageModelV3StreamPart>): ReadableStream<LanguageModelV3StreamPart> {
  const stripper = createThinkStripper();
  let textId: string | null = null;
  let textStarted = false;

  return stream.pipeThrough(
    new TransformStream<LanguageModelV3StreamPart, LanguageModelV3StreamPart>({
      transform(part, controller) {
        if (part.type === "reasoning-start" || part.type === "reasoning-delta" || part.type === "reasoning-end") return;
        if (part.type === "text-start") {
          textId = part.id;
          textStarted = false;
          return;
        }
        if (part.type === "text-delta") {
          const visible = stripper.push(part.delta);
          if (!visible) return;
          if (!textStarted) {
            controller.enqueue({ type: "text-start", id: part.id });
            textStarted = true;
            textId = part.id;
          }
          controller.enqueue({ ...part, delta: visible });
          return;
        }
        if (part.type === "text-end") {
          const rest = stripper.flush();
          if (rest) {
            if (!textStarted) {
              controller.enqueue({ type: "text-start", id: part.id });
              textStarted = true;
            }
            controller.enqueue({ type: "text-delta", id: part.id, delta: rest });
          }
          if (textStarted) controller.enqueue(part);
          textId = null;
          textStarted = false;
          return;
        }
        controller.enqueue(part);
      },
      flush(controller) {
        const rest = stripper.flush();
        if (rest && textId) {
          if (!textStarted) controller.enqueue({ type: "text-start", id: textId });
          controller.enqueue({ type: "text-delta", id: textId, delta: rest });
          controller.enqueue({ type: "text-end", id: textId });
        }
      },
    })
  );
}

/** Drops reasoning parts and `<think>` blocks from generate/stream results. */
export function hideReasoningFromModel(model: LanguageModelV3): LanguageModelV3 {
  return {
    specificationVersion: "v3",
    provider: model.provider,
    modelId: model.modelId,
    supportedUrls: model.supportedUrls,
    doGenerate: async (options) => {
      const result = await model.doGenerate(options);
      return {
        ...result,
        content: result.content
          .filter((part) => part.type !== "reasoning")
          .map((part) => (part.type === "text" ? { ...part, text: stripThinkBlocks(part.text) } : part)),
      };
    },
    doStream: async (options) => {
      const result = await model.doStream(options);
      return { ...result, stream: stripReasoningStream(result.stream) };
    },
  };
}

/** Last line of defence before a message is stored: no reasoning parts, no think tags in text. */
export function stripReasoningFromMessage(message: UIMessage): UIMessage {
  return {
    ...message,
    parts: message.parts
      .filter((part) => part.type !== "reasoning")
      .map((part) => (part.type === "text" ? { ...part, text: stripThinkBlocks(part.text) } : part)),
  };
}
