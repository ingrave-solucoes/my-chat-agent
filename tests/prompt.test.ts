import { describe, expect, it } from "vitest";
import { extraDocs, searchKnowledge } from "../src/knowledge";
import { systemPrompt } from "../src/prompt";

const prompt = () =>
  systemPrompt({
    now: new Date("2026-10-14T17:00:00Z"),
    timeZone: "America/Sao_Paulo",
    hours: "segunda a sexta, das 09:00 às 18:00",
    open: true,
  });

describe("system prompt", () => {
  it("treats Ingrave and Cizzars as products of Ingrave Soluções", () => {
    const text = prompt();
    expect(text).toContain("A Ingrave e a Cizzars são produtos distintos da mesma empresa, a Ingrave Soluções (CNPJ 40.872.844/0001-47, Palmas/TO).");
    expect(text).toContain("A Ingrave é a plataforma de atendimento ao cliente com WhatsApp e o agente de IA Captain.");
    expect(text).toContain("A Cizzars (https://cizzars.com.br) é um CRM nativo de IA.");
    expect(text).toContain("Não misture os dois produtos.");
    expect(text).toContain("Não descreva recursos da Cizzars além dessa frase.");
    expect(text).toContain("Para perguntas sobre a Cizzars, indique https://cizzars.com.br.");
    expect(text).not.toMatch(/empresas diferentes/i);
  });

  it("describes Captain with the site wording", () => {
    const text = prompt();
    expect(text).toContain("O Captain entende cada pedido, resume históricos, sugere respostas a partir do seu conteúdo e organiza a fila sozinho. Sua equipe continua no controle de cada mensagem enviada.");
    expect(text).toContain("O Captain resume conversas, sugere respostas com base no seu conteúdo e ajusta o tom, sem tirar o humano da conversa.");
    expect(text).toContain("Você decide. O Captain pode sugerir rascunhos para a equipe aprovar e também atender em canais definidos, transferindo para uma pessoa quando necessário.");
    expect(text).toContain("Não diga que o Captain responde clientes automaticamente.");
    expect(text).not.toContain("IA que responde clientes");
  });

  it("offers registrar_contato when the visitor shares name and e-mail", () => {
    const text = prompt();
    expect(text).toContain('Se o visitante informar espontaneamente nome e e-mail (por exemplo, "Meu nome é X, email y@z.com"), ofereça registrar o contato e chame registrar_contato');
    expect(text).toContain("o cartão de confirmação aparece na tela");
  });

  it("asks for a short price answer with the pricing link", () => {
    expect(prompt()).toContain("Se a pergunta for sobre preço ou planos, responda em uma lista curta com os valores oficiais e inclua sempre o link https://ingrave.com.br/precos.");
  });

  it("answers in pt-BR unless the visitor writes in another language, and never ends without text", () => {
    const text = prompt();
    expect(text).toContain("Responda sempre em português do Brasil, a menos que o visitante escreva em outro idioma; nesse caso, responda nesse idioma.");
    expect(text).toContain("Nunca encerre um turno sem texto visível para o visitante.");
  });
});

describe("knowledge extras", () => {
  it("finds the Cizzars distinction", () => {
    const hit = searchKnowledge("A Ingrave é a mesma coisa que a Cizzars?")[0];
    expect(hit.title).toContain("Cizzars");
    expect(hit.text).toContain("Ingrave Soluções");
    expect(hit.text).toContain("CRM nativo de IA");
  });

  it("finds the Captain wording from the site", () => {
    const hits = searchKnowledge("O Captain responde clientes automaticamente?");
    expect(hits.some((item) => item.text.includes("Sua equipe continua no controle de cada mensagem enviada"))).toBe(true);
    expect(extraDocs.some((doc) => doc.id === "extra-captain")).toBe(true);
  });
});
