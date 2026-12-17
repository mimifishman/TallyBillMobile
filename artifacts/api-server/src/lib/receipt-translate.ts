/**
 * Translating item names: POST /api/ocr/translate.
 *
 * 2026-12-17: every translation failed with a 500 in about 100 ms. Replit's
 * OpenAI integration stopped serving gpt-4o, the only translator, and answers
 *
 *   400 Model 'gpt-4o' is not supported.
 *
 * (gpt-4.1 the same; gpt-5.4 still answered). Scans kept working because they
 * read with Gemini. The route turned the 400 into a 500 without logging it, so
 * the deployment logs showed only "failed with status code 500".
 *
 * So translation now names a LIST of models and tries them in order, each
 * through its own integration: Gemini first (the one every scan already
 * depends on), then gpt-5.4 on OpenAI. One provider retiring a model no
 * longer turns the Translate button off. Every failure is logged with the
 * provider's own message.
 */
import type OpenAI from "openai";
import { chatCompletion, claudeMessage, geminiGenerate, isClaude, isGemini, RECEIPT_TOKEN_CEILING } from "./model-call";

export interface Translator {
  model: string;
  /** "none" turns Gemini's thinking off; for OpenAI it is the reasoning effort. */
  effort: string | null;
}

export const DEFAULT_TRANSLATORS = "gemini-3.5-flash:none,gpt-5.4:low";

/** "gemini-3.5-flash:none,gpt-5.4:low" → in order. Empty or "off" → the default. */
export function parseTranslators(value: string | undefined): Translator[] {
  const v = (value ?? "").trim();
  const list = v === "" || v === "off" ? DEFAULT_TRANSLATORS : v;
  return list
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [model, effort] = part.split(":").map((x) => x.trim());
      return { model: model!, effort: effort || null };
    });
}

export function translatePrompt(targetLanguage: string): string {
  return `You are a translator specializing in restaurant menu and receipt items. Translate each item description into ${targetLanguage}. Preserve the meaning and keep translations concise (similar length to original). Translate the words that are written, never a different dish you think was meant: if a word is not one you know, or is a dish or brand name, transliterate it into ${targetLanguage}'s alphabet instead of guessing a meaning. Return ONLY valid JSON with this exact structure: {"translations": ["translated item 1", "translated item 2", ...]}. The output array must have exactly the same number of items as the input, in the same order.`;
}

export function translateInput(descriptions: string[], targetLanguage: string): string {
  const numberedList = descriptions.map((d, i) => `${i + 1}. ${d}`).join("\n");
  return `Translate these receipt items into ${targetLanguage}:\n${numberedList}`;
}

/**
 * The model's reply as exactly `count` strings, or a reason it is not usable.
 * A reason rather than a throw, so the next model is tried.
 */
export function parseTranslations(raw: string, count: number): { translations: string[] } | { problem: string } {
  if (!raw.trim()) return { problem: "empty response" };
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return { problem: "no JSON found" };
  let parsed: { translations?: unknown };
  try {
    parsed = JSON.parse(jsonMatch[0]) as { translations?: unknown };
  } catch {
    return { problem: "invalid JSON" };
  }
  const t = parsed.translations;
  if (!Array.isArray(t) || t.length !== count) return { problem: "result count does not match input count" };
  return { translations: t.map((x) => (typeof x === "string" ? x : String(x ?? ""))) };
}

const TRANSLATE_DEADLINE_MS = 20_000;

async function askTranslator(
  openai: () => OpenAI,
  t: Translator,
  system: string,
  input: string,
): Promise<string> {
  if (isGemini(t.model)) {
    return geminiGenerate(t.model, system, [{ text: input }], {
      deadlineMs: TRANSLATE_DEADLINE_MS,
      thinking: t.effort !== "none",
    });
  }
  if (isClaude(t.model)) {
    return claudeMessage(t.model, system, [{ type: "text", text: input }], {
      deadlineMs: TRANSLATE_DEADLINE_MS,
      maxTokens: 4_000,
      thinking: false,
    });
  }
  const completion = await chatCompletion(
    openai(),
    {
      model: t.model,
      ...(t.effort ? { reasoning_effort: t.effort as OpenAI.ReasoningEffort } : { temperature: 0 }),
      // A reasoning model's thinking counts against this; too small and it answers nothing.
      max_completion_tokens: RECEIPT_TOKEN_CEILING,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: input },
      ],
    },
    { timeout: TRANSLATE_DEADLINE_MS, maxRetries: 0 },
  );
  return completion.choices[0]?.message?.content ?? "";
}

export interface TranslateOutcome {
  translations: string[] | null;
  /** Which model's answer was used. */
  model: string | null;
  /** One line per model that failed, with the provider's own message. */
  failures: string[];
}

export async function translateItems(
  openai: () => OpenAI,
  translators: Translator[],
  descriptions: string[],
  targetLanguage: string,
): Promise<TranslateOutcome> {
  const system = translatePrompt(targetLanguage);
  const input = translateInput(descriptions, targetLanguage);
  const failures: string[] = [];
  for (const t of translators) {
    try {
      const raw = await askTranslator(openai, t, system, input);
      const result = parseTranslations(raw, descriptions.length);
      if ("translations" in result) return { translations: result.translations, model: t.model, failures };
      failures.push(`${t.model}: ${result.problem}`);
    } catch (err) {
      failures.push(`${t.model}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { translations: null, model: null, failures };
}
