/* Per-turn helpers: contact offer from the latest visitor message, language detection,
   and price-question handling. The model still writes the reply; these rules make the
   confirmation card, the reply language and the pricing link reliable. */

export const PRECOS_URL = "https://ingrave.com.br/precos";

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

const NAME_PATTERNS = [
  /\b(?:meu nome(?: completo)? [ée]|me chamo)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’.\- ]{0,80}?)(?=\s*(?:,|;|\.|!|\?|email|e-mail|\bmail\b|$))/i,
  /\bnome\s*[:\-]\s*([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’.\- ]{0,80}?)(?=\s*(?:,|;|\.|!|\?|email|e-mail|\bmail\b|$))/i,
  /\b(?:my name is|i am|i'm)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’.\- ]{0,80}?)(?=\s*(?:,|;|\.|!|\?|email|e-mail|\bmail\b|$))/i,
];

export type ContactOffer = { nome: string; email: string; interesse: string };

export type VisitorLanguage = "pt" | "en" | "es" | "fr";

const LANGUAGE_LABEL: Record<VisitorLanguage, string> = {
  pt: "português do Brasil",
  en: "inglês",
  es: "espanhol",
  fr: "francês",
};

const PT_WORDS = /\b(você|voce|não|nao|obrigad[oa]|olá|ola|quanto|custa|preço|preco|preços|precos|quero|preciso|qual|quais|também|tambem|atendimento|plano|planos)\b/gi;
const EN_WORDS = /\b(hi|hello|hey|what|what's|whats|how|does|do|is|are|the|and|please|thanks|thank|can|could|would|price|pricing|cost|your|you)\b/gi;
const ES_WORDS = /\b(hola|gracias|usted|ustedes|precio|cómo|cuánto|cuanto)\b/gi;
const FR_WORDS = /\b(bonjour|merci|comment|quel|quelle|prix)\b/gi;

const countMatches = (text: string, pattern: RegExp) => {
  pattern.lastIndex = 0;
  return text.match(pattern)?.length ?? 0;
};

/** Latest visitor message: e-mail is required; a name is required to open the confirmation card. */
export function extractContactOffer(text: string): ContactOffer | undefined {
  const email = text.match(EMAIL_RE)?.[0];
  if (!email) return undefined;
  let nome = "";
  for (const pattern of NAME_PATTERNS) {
    const match = text.match(pattern)?.[1]?.replace(/\s+/g, " ").trim();
    if (match && match.length >= 2) {
      nome = match;
      break;
    }
  }
  if (!nome) return undefined;
  return {
    nome: nome.slice(0, 120),
    email: email.slice(0, 200),
    interesse: "Visitante compartilhou nome e e-mail no chat do site.",
  };
}

export function visitorMessageHasEmail(text: string) {
  return EMAIL_RE.test(text);
}

/** Simple per-turn heuristic. Defaults to Brazilian Portuguese. */
export function detectVisitorLanguage(text: string): VisitorLanguage {
  const sample = text.trim();
  if (!sample) return "pt";
  const pt = countMatches(sample, PT_WORDS) + (/[ãõç]/i.test(sample) ? 2 : 0);
  const en = countMatches(sample, EN_WORDS);
  const es = countMatches(sample, ES_WORDS);
  const fr = countMatches(sample, FR_WORDS);
  if (en >= 2 && en > pt && en >= es && en >= fr) return "en";
  if (es >= 2 && es > pt && es > en && es >= fr) return "es";
  if (fr >= 2 && fr > pt && fr > en && fr > es) return "fr";
  return "pt";
}

export function languageInstruction(language: VisitorLanguage) {
  if (language === "pt") return "O visitante escreveu em português do Brasil; responda em português do Brasil.";
  return `O visitante escreveu em ${LANGUAGE_LABEL[language]}; responda em ${LANGUAGE_LABEL[language]}.`;
}

export function isPriceQuestion(text: string) {
  return /\b(quanto custa|quanto fica|preço|preco|preços|precos|planos?|mensalidade|how much|price|pricing)\b/i.test(text);
}

export function priceInstruction() {
  return `A pergunta é sobre preço ou planos. Responda de forma curta: no máximo uma lista com os valores oficiais, sem repetir todos os detalhes. Inclua sempre o link ${PRECOS_URL}.`;
}

export function contactForceInstruction(offer: ContactOffer) {
  return [
    "O visitante informou nome e e-mail nesta mensagem e ainda não registrou o contato nesta conversa.",
    "Chame agora a ferramenta registrar_contato com exatamente estes dados:",
    `nome: ${offer.nome}`,
    `email: ${offer.email}`,
    `interesse: ${offer.interesse}`,
    "Não peça confirmação só em texto: o cartão de confirmação aparece depois da chamada, e nada é enviado sem o visitante confirmar.",
    "Escreva também uma frase curta para o visitante.",
  ].join("\n");
}

export function contactAskNameInstruction() {
  return "O visitante informou um e-mail, mas não o nome. Peça o nome e, quando tiver nome e e-mail, chame registrar_contato para mostrar o cartão de confirmação.";
}

/** Extra system text for this turn: language, price and contact handling. */
export function turnInstructions({
  visitorText,
  leadShared,
}: {
  visitorText: string;
  leadShared?: boolean;
}) {
  const language = detectVisitorLanguage(visitorText);
  const lines = [languageInstruction(language)];
  if (isPriceQuestion(visitorText)) lines.push(priceInstruction());
  if (!leadShared && visitorMessageHasEmail(visitorText)) {
    const offer = extractContactOffer(visitorText);
    lines.push(offer ? contactForceInstruction(offer) : contactAskNameInstruction());
  }
  return { language, offer: !leadShared ? extractContactOffer(visitorText) : undefined, text: lines.join("\n") };
}

export function replyHasPrecosLink(text: string) {
  return text.includes(PRECOS_URL);
}
