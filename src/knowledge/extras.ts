/* Facts the assistant must keep even when they are not in the crawled site pages.
   CNPJ and Palmas/TO are published at https://ingrave.com.br/politica-de-privacidade.
   Captain wording is quoted from https://ingrave.com.br/produto/captain and
   https://ingrave.com.br/recursos/captain. */

export type ExtraDoc = { id: string; title: string; url: string; text: string };

export const extraDocs: ExtraDoc[] = [
  {
    id: "extra-empresa-cizzars",
    title: "Ingrave, Cizzars e Ingrave Soluções",
    url: "https://ingrave.com.br/politica-de-privacidade",
    text: [
      "A Ingrave e a Cizzars são produtos distintos da mesma empresa, a Ingrave Soluções (CNPJ 40.872.844/0001-47, Palmas/TO).",
      "A Ingrave é a plataforma de atendimento ao cliente com WhatsApp e o agente de IA Captain.",
      "A Cizzars (https://cizzars.com.br) é um CRM nativo de IA.",
      "Perguntas sobre a Cizzars: indique https://cizzars.com.br. Não misture os dois produtos e não descreva recursos da Cizzars além dessa frase.",
      "A política de privacidade de ingrave.com.br informa o CNPJ 40.872.844/0001-47 e Palmas/TO.",
    ].join("\n"),
  },
  {
    id: "extra-captain",
    title: "Captain",
    url: "https://ingrave.com.br/produto/captain",
    text: [
      "Captain, a IA que trabalha ao lado da sua equipe.",
      "O Captain entende cada pedido, resume históricos, sugere respostas a partir do seu conteúdo e organiza a fila sozinho. Sua equipe continua no controle de cada mensagem enviada.",
      "O Captain resume conversas, sugere respostas com base no seu conteúdo e ajusta o tom, sem tirar o humano da conversa.",
      "Um copiloto de IA que ajuda a equipe a responder. A equipe revisa, ajusta e envia. Ninguém começa do zero.",
      "P: O Captain responde sozinho para o cliente?",
      "R: Você decide. O Captain pode sugerir rascunhos para a equipe aprovar e também atender em canais definidos, transferindo para uma pessoa quando necessário.",
    ].join("\n"),
  },
];
