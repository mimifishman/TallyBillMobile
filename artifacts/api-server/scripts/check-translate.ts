/**
 * Pins translation's fallback. Run: pnpm run check:translate
 *
 * On 2026-12-17 Replit stopped serving gpt-4o, translation's only model, and
 * every Translate tap failed. Translation now tries a list of models in order.
 * No network here: Gemini has no credentials in this script, so it fails at
 * once the way a retired model does, and a stub stands in for OpenAI.
 */
import { parseTranslations, parseTranslators, translateItems, DEFAULT_TRANSLATORS } from "../src/lib/receipt-translate.ts";

delete process.env["GEMINI_API_KEY"];
delete process.env["AI_INTEGRATIONS_GEMINI_API_KEY"];
delete process.env["AI_INTEGRATIONS_GEMINI_BASE_URL"];

let failed = 0;
function check(name: string, ok: boolean, got?: unknown) {
  if (!ok) {
    failed++;
    console.log(`FAIL  ${name}`);
    if (got !== undefined) console.log("      got  " + JSON.stringify(got));
  } else console.log(`PASS  ${name}`);
}

function stub(answer: (model: string) => string | Error) {
  const asked: string[] = [];
  const client = {
    chat: {
      completions: {
        create: async (params: { model: string }) => {
          asked.push(params.model);
          const a = answer(params.model);
          if (a instanceof Error) throw a;
          return { choices: [{ message: { content: a } }] };
        },
      },
    },
  };
  return { openai: () => client as never, asked };
}

// Settings
check("unset uses the default list", JSON.stringify(parseTranslators(undefined)) === JSON.stringify(parseTranslators(DEFAULT_TRANSLATORS)));
check("default does not start with gpt-4o", parseTranslators(undefined)[0]?.model !== "gpt-4o", parseTranslators(undefined));
check("a list keeps its order and efforts", JSON.stringify(parseTranslators("gpt-5.4:low, gemini-3.5-flash:none")) ===
  JSON.stringify([{ model: "gpt-5.4", effort: "low" }, { model: "gemini-3.5-flash", effort: "none" }]));

// Parsing replies
check("good reply", JSON.stringify(parseTranslations('{"translations":["Schnitzel","Green salad"]}', 2)) === '{"translations":["Schnitzel","Green salad"]}');
check("wrong count is refused", "problem" in parseTranslations('{"translations":["Schnitzel"]}', 2));
check("empty is refused", "problem" in parseTranslations("", 1));
check("not JSON is refused", "problem" in parseTranslations("sorry", 1));

// Gemini unavailable, gpt-4o retired, gpt-5.4 answers: the user still gets a translation.
{
  const s = stub((m) => (m === "gpt-4o" ? Object.assign(new Error("400 Model 'gpt-4o' is not supported."), { status: 400 }) : '{"translations":["Schnitzel","Green salad"]}'));
  const out = await translateItems(s.openai, parseTranslators("gemini-3.5-flash:none,gpt-4o,gpt-5.4:low"), ["שניצל", "סלט ירוק"], "English");
  check("falls through to the model that answers", out.model === "gpt-5.4" && out.translations?.length === 2, out);
  check("records each failure with the provider's message", out.failures.length === 2 && /not supported/.test(out.failures[1] ?? ""), out.failures);
  check("asked OpenAI only for the OpenAI models, in order", JSON.stringify(s.asked) === '["gpt-4o","gpt-5.4"]', s.asked);
}

// A model that answers with the wrong count does not end it either.
{
  const s = stub((m) => (m === "a-model" ? '{"translations":["only one"]}' : '{"translations":["x","y"]}'));
  const out = await translateItems(s.openai, parseTranslators("a-model,b-model"), ["1", "2"], "English");
  check("a bad answer moves on to the next model", out.model === "b-model", out);
}

// Every model failing gives no translations and every reason.
{
  const s = stub(() => Object.assign(new Error("400 nope"), { status: 400 }));
  const out = await translateItems(s.openai, parseTranslators("gemini-3.5-flash:none,gpt-5.4:low"), ["1"], "English");
  check("all failing returns null with reasons", out.translations === null && out.failures.length === 2, out);
}

if (failed) {
  console.log(`\n${failed} failed`);
  process.exit(1);
}
console.log("\nall passed");
