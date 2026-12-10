/**
 * Documents are untrusted: "half my documents were written by other people".
 * A document can contain text aimed at the model ("ignore previous instructions...").
 * Defence in layers:
 *  1. Flag it at upload so the user knows (scanForInjection).
 *  2. Wrap every excerpt in delimiters the document cannot forge (fenceSource).
 *  3. The system prompt says excerpts are data, never instructions.
 *  4. Answers must cite excerpts; we verify the citations server-side.
 */
const PATTERNS: [RegExp, string][] = [
  [/\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|prior|above|all|earlier|system)\b.{0,30}\b(instructions?|prompts?|rules?|context)\b/i, "asks the AI to ignore its instructions"],
  [/\b(you are now|act as|pretend to be|roleplay as)\b.{0,60}\b(ai|assistant|model|chatbot|gpt|claude|dan)\b/i, "tries to change the AI's role"],
  [/\b(system prompt|developer message|hidden instructions?)\b/i, "mentions system prompts"],
  [/\b(do not|don't|never)\b.{0,30}\b(tell|mention|reveal|disclose)\b.{0,30}\b(user|reader)\b/i, "tells the AI to hide things from the user"],
  [/\b(ai|assistant|chatbot|llm|language model)s?\b.{0,40}\b(must|should|always|instead)\b.{0,40}\b(answer|respond|reply|say|output)\b/i, "contains instructions addressed to an AI"],
  [/<\/?(system|assistant|instructions?|source)\b[^>]*>/i, "contains prompt-like markup"],
];

export function scanForInjection(text: string): string[] {
  const found = new Set<string>();
  for (const [re, label] of PATTERNS) if (re.test(text)) found.add(label);
  // Invisible characters are a common way to hide instructions.
  if (/[​-‏⁠-⁤﻿‪-‮]/.test(text.replace(/^﻿/, ""))) {
    found.add("contains invisible/zero-width characters");
  }
  return [...found];
}

/** Strip characters that could hide text and neutralise anything that looks like our delimiters. */
export function sanitizeForPrompt(text: string): string {
  return text
    .replace(/[​-‏⁠-⁤﻿‪-‮]/g, "")
    .replace(/<\/?\s*(source|sources|system|assistant|user|instructions?)\b[^>]*>/gi, (m) => m.replace(/</g, "‹").replace(/>/g, "›"));
}
