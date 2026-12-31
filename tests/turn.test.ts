import { describe, expect, it } from "vitest";
import { systemPrompt } from "../src/prompt";
import {
  PRECOS_URL,
  detectVisitorLanguage,
  extractContactOffer,
  isPriceQuestion,
  languageInstruction,
  turnInstructions,
} from "../src/turn";

describe("contact offer", () => {
  it("reads name and e-mail from the diagnostic message", () => {
    expect(extractContactOffer("Meu nome é Teste Diagnóstico, email teste-diagnostico@example.com")).toEqual({
      nome: "Teste Diagnóstico",
      email: "teste-diagnostico@example.com",
      interesse: "Visitante compartilhou nome e e-mail no chat do site.",
    });
  });

  it("does not open the card when the message has an e-mail but no name", () => {
    expect(extractContactOffer("meu email é ana@example.com")).toBeUndefined();
  });

  it("does not force the card after the contact was already registered", () => {
    const turn = turnInstructions({
      visitorText: "Meu nome é Teste Diagnóstico, email teste-diagnostico@example.com",
      leadShared: true,
    });
    expect(turn.offer).toBeUndefined();
    expect(turn.text).not.toContain("registrar_contato");
  });

  it("asks the model to call registrar_contato when name and e-mail arrive together", () => {
    const turn = turnInstructions({
      visitorText: "Meu nome é Teste Diagnóstico, email teste-diagnostico@example.com",
    });
    expect(turn.offer?.email).toBe("teste-diagnostico@example.com");
    expect(turn.text).toContain("Chame agora a ferramenta registrar_contato");
    expect(turn.text).toContain("nome: Teste Diagnóstico");
  });
});

describe("visitor language", () => {
  it("defaults to Brazilian Portuguese", () => {
    expect(detectVisitorLanguage("Quanto custa a Ingrave?")).toBe("pt");
    expect(languageInstruction("pt")).toBe("O visitante escreveu em português do Brasil; responda em português do Brasil.");
  });

  it("detects the English diagnostic question", () => {
    expect(detectVisitorLanguage("Hi! What is Ingrave and what does the Captain do?")).toBe("en");
    expect(languageInstruction("en")).toBe("O visitante escreveu em inglês; responda em inglês.");
  });

  it("injects the per-turn language instruction into the prompt", () => {
    const turn = turnInstructions({ visitorText: "Hi! What is Ingrave and what does the Captain do?" });
    const text = systemPrompt({
      now: new Date("2026-10-14T17:00:00Z"),
      timeZone: "America/Sao_Paulo",
      hours: "segunda a sexta, das 09:00 às 18:00",
      open: true,
      turnNote: turn.text,
    });
    expect(text).toContain("O visitante escreveu em inglês; responda em inglês.");
  });
});

describe("price answers", () => {
  it("recognises a price question and requires the pricing link", () => {
    expect(isPriceQuestion("Quanto custa a Ingrave?")).toBe(true);
    const turn = turnInstructions({ visitorText: "Quanto custa a Ingrave?" });
    expect(turn.text).toContain(PRECOS_URL);
    expect(turn.text).toContain("Responda de forma curta");
  });

  it("keeps the pricing rule in the system prompt", () => {
    const text = systemPrompt({
      now: new Date("2026-10-14T17:00:00Z"),
      timeZone: "America/Sao_Paulo",
      hours: "segunda a sexta, das 09:00 às 18:00",
      open: true,
    });
    expect(text).toContain("inclua sempre o link https://ingrave.com.br/precos");
  });
});
