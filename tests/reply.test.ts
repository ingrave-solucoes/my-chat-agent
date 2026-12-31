import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import { createTurnReplyTracker, EMPTY_TURN_FALLBACK, fallbackTextChunks, isTerminalStreamError, messageHasVisitorReply } from "../src/reply";

describe("empty turn fallback", () => {
  it("asks for a fallback when the stream has no text and no card", () => {
    const tracker = createTurnReplyTracker();
    tracker.observe({ type: "start" });
    tracker.observe({ type: "tool-input-start", toolCallId: "t1", toolName: "buscar_conhecimento" });
    tracker.observe({ type: "tool-output-error", toolCallId: "t1", errorText: "JSON parsing failed" });
    expect(tracker.needsFallback()).toBe(true);
    expect(fallbackTextChunks().some((chunk) => chunk.type === "text-delta" && chunk.delta === EMPTY_TURN_FALLBACK)).toBe(true);
  });

  it("does not replace a confirmation or handoff card", () => {
    const contact = createTurnReplyTracker();
    contact.observe({ type: "tool-input-available", toolCallId: "c1", toolName: "registrar_contato", input: {} });
    contact.observe({ type: "tool-approval-request", approvalId: "a1", toolCallId: "c1" });
    expect(contact.needsFallback()).toBe(false);

    const handoff = createTurnReplyTracker();
    handoff.observe({ type: "tool-input-available", toolCallId: "h1", toolName: "transferir_para_humano", input: {} });
    handoff.observe({ type: "tool-output-available", toolCallId: "h1", output: { ok: true, message: "Conversa transferida." } });
    expect(handoff.needsFallback()).toBe(false);
  });

  it("does not replace a normal text reply", () => {
    const tracker = createTurnReplyTracker();
    tracker.observe({ type: "text-delta", id: "txt", delta: "Olá! Eu sou a Íris." });
    expect(tracker.needsFallback()).toBe(false);
  });

  it("treats stream error chunks as terminal so they are not forwarded before the fallback", () => {
    expect(isTerminalStreamError({ type: "error", errorText: "An error occurred." })).toBe(true);
    expect(isTerminalStreamError({ type: "text-delta", id: "txt", delta: "Oi" })).toBe(false);
  });

  it("keeps a continuation that already has a handoff card", () => {
    const prior: UIMessage = {
      id: "asst",
      role: "assistant",
      parts: [{ type: "tool-transferir_para_humano", toolCallId: "h1", state: "output-available", input: { motivo: "vendas", resumo: "quer falar com alguém da equipe" }, output: { ok: true } }],
    };
    expect(messageHasVisitorReply(prior)).toBe(true);
    expect(createTurnReplyTracker(prior).needsFallback()).toBe(false);
  });

  it("does not apologize after a successful booking or calculator card", () => {
    const booking = createTurnReplyTracker();
    booking.observe({ type: "tool-input-available", toolCallId: "b1", toolName: "agendar_demonstracao", input: {} });
    booking.observe({ type: "tool-output-available", toolCallId: "b1", output: { url: "https://example.com" } });
    expect(booking.needsFallback()).toBe(false);
  });

  it("asks for a fallback when a denied confirmation leaves the continuation empty", () => {
    const prior: UIMessage = {
      id: "asst",
      role: "assistant",
      parts: [{ type: "tool-registrar_contato", toolCallId: "c1", state: "output-denied", input: { nome: "Ana", email: "ana@ex.com", interesse: "planos" }, approval: { id: "a1", approved: false } }],
    };
    expect(createTurnReplyTracker(prior).needsFallback()).toBe(true);
  });
});
