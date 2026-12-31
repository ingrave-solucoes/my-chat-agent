/* When a model turn ends with nothing the visitor can read — no text and no
   confirmation/handoff card — the chat would otherwise sit on a busy chip.
   The fallback is written into the same UI message stream AIChatAgent persists. */

import { generateId, type UIMessage, type UIMessageChunk } from "ai";

export const EMPTY_TURN_FALLBACK =
  "Desculpe, tive um problema para responder agora. Você pode tentar de novo ou falar com a equipe em https://ingrave.com.br/contato.";

const CARD_TOOLS = new Set(["registrar_contato", "transferir_para_humano"]);

const textOf = (message: UIMessage) =>
  message.parts
    .filter((part): part is { type: "text"; text: string } => part.type === "text")
    .map((part) => part.text)
    .join("")
    .trim();

function partIsCard(part: UIMessage["parts"][number]): boolean {
  if (!("toolCallId" in part) || !("state" in part)) return false;
  const name = "toolName" in part ? String(part.toolName) : part.type.startsWith("tool-") ? part.type.slice(5) : "";
  if (!CARD_TOOLS.has(name)) return false;
  return part.state === "approval-requested" || part.state === "approval-responded" || part.state === "output-available" || part.state === "output-denied";
}

/** True when the assistant message already shows text or a contact/handoff card. */
export function messageHasVisitorReply(message: UIMessage | undefined): boolean {
  if (!message || message.role !== "assistant") return false;
  if (textOf(message)) return true;
  return message.parts.some(partIsCard);
}

export function chunkHasVisitorText(chunk: UIMessageChunk): boolean {
  return chunk.type === "text-delta" && Boolean(chunk.delta?.trim());
}

/** Error chunks abort persistence in AIChatAgent; the turn then gets the fallback text instead. */
export function isTerminalStreamError(chunk: UIMessageChunk): boolean {
  return chunk.type === "error";
}

/** Tracks tool names so a later output/approval chunk can be recognised as a card. */
export function createTurnReplyTracker(prior?: UIMessage) {
  const toolNames = new Map<string, string>();
  let sawText = Boolean(prior && textOf(prior));
  let sawCard = Boolean(prior?.parts.some(partIsCard));

  if (prior) {
    for (const part of prior.parts) {
      if ("toolCallId" in part && "toolName" in part) toolNames.set(String(part.toolCallId), String(part.toolName));
      else if ("toolCallId" in part && part.type.startsWith("tool-")) toolNames.set(String(part.toolCallId), part.type.slice(5));
    }
  }

  return {
    observe(chunk: UIMessageChunk) {
      if (chunkHasVisitorText(chunk)) sawText = true;
      if (chunk.type === "tool-input-start" || chunk.type === "tool-input-available" || chunk.type === "tool-input-error") {
        toolNames.set(chunk.toolCallId, chunk.toolName);
      }
      if (chunk.type === "tool-approval-request") {
        const name = toolNames.get(chunk.toolCallId);
        if (!name || CARD_TOOLS.has(name)) sawCard = true;
      }
      if (chunk.type === "tool-output-available" || chunk.type === "tool-output-denied") {
        const name = toolNames.get(chunk.toolCallId);
        if (name && CARD_TOOLS.has(name)) sawCard = true;
      }
    },
    needsFallback() {
      return !sawText && !sawCard;
    },
  };
}

export function fallbackTextChunks(text = EMPTY_TURN_FALLBACK): UIMessageChunk[] {
  const id = generateId();
  return [
    { type: "text-start", id },
    { type: "text-delta", id, delta: text },
    { type: "text-end", id },
  ];
}
