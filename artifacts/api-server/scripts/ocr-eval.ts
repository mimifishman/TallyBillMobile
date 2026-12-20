/**
 * Receipt scan eval harness.
 *
 *   pnpm run eval:ocr                     score every fixture
 *   pnpm run eval:ocr -- --only he        only Hebrew fixtures
 *   pnpm run eval:ocr -- --repeat 3       run each receipt 3 times (latency spread)
 *   OCR_BASE=http://localhost:5000 pnpm run eval:ocr
 *   OCR_FIXTURES=/path/to/other/photos pnpm run eval:ocr
 *   pnpm run eval:ocr -- --local        call the model directly, no server
 *   pnpm run eval:ocr -- --local --models gpt-4o,gemini-3-pro-preview
 *                                       score several models over the same
 *                                       fixtures, reported side by side
 *
 * Posts each photo to the running server's /api/ocr, so what it measures is the
 * real path the app takes — the same prompt, the same model, the same network.
 * Latency here is what a user actually waits.
 *
 * `--local` instead calls the model straight from here, using the prompt and the
 * parsing this repo currently holds. That is how a prompt change gets scored
 * before it is deployed anywhere: the server route can only ever run the code
 * that is already live. It needs the two OCR variables, which it reads from
 * artifacts/api-server/.env.local — a gitignored file that never goes near a
 * commit. Latency from a --local run is not comparable to a server run, since
 * it skips the app's own network hop.
 *
 * Put photos in fixtures/receipts/ (gitignored — real receipts carry personal
 * data). Prefix the filename with the language so English and Hebrew are scored
 * apart, never blended: `he-cafe-faded.jpg`, `en-diner-long.jpg`. A blended
 * average hides a Hebrew regression, which is the whole reason this splits.
 *
 * Hand-checked truth is optional but is what turns timing into accuracy. Put it
 * in fixtures/expected/<same basename>.json:
 *
 *   { "items": 12, "total": 431.25, "currency": "ILS", "taxAmount": null }
 *
 * where `items` counts line items as a person reads them (a quantity-3 line is
 * ONE item) and `total` is the printed sum of those items, before tax and tip.
 *
 * `taxAmount` is scored only when the key is present, and null is a real
 * expectation rather than "do not score". It is the tax the receipt ADDS ON TOP
 * of the items. Where the prices already include the tax — a French "TOTAL TTC"
 * ticket, any Israeli receipt — the right answer is null, because the app adds
 * taxAmount to the items and would otherwise bill the tax a second time.
 *
 * `--models` scores each model over every fixture and labels the rows with it,
 * so candidates are compared on identical bytes in one command. It only works
 * with `--local`, on purpose: a deployed route takes its model from the server
 * environment, so that a public endpoint cannot be told by its caller which
 * model to spend money on. Probe ids with `pnpm run probe:models` first — a
 * model that cannot see an image should not cost fourteen receipts to find out.
 *
 * Raw model output for each run lands in fixtures/out/, to diff after a change.
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { basename, extname, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import OpenAI from "openai";
import { parseNamesReaders, scanReceipt, type Effort } from "../src/lib/receipt-scan.ts";

const here = dirname(fileURLToPath(import.meta.url));
/** Override to score a different set, e.g. upright copies of the same photos. */
const RECEIPTS = process.env["OCR_FIXTURES"] ?? join(here, "..", "fixtures", "receipts");
const EXPECTED = join(here, "..", "fixtures", "expected");
const OUT = join(here, "..", "fixtures", "out");

const BASE = process.env["OCR_BASE"] ?? "https://tallybill.app";
/** The scan budget the whole feature is held to. */
const BUDGET_MS = 20_000;

function arg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i === -1 ? undefined : process.argv[i + 1];
}
const only = arg("--only");
const local = process.argv.includes("--local");
const repeat = Number(arg("--repeat") ?? 1);
/**
 * --pause SECONDS between scans. Nonstop scans (about six a minute) make the
 * model gateway answer 429, which skips the names readings and blurs a names
 * comparison; real use is far lighter. Seen 2026-09-28.
 */
const pauseMs = Number(arg("--pause") ?? 0) * 1000;
/** Candidate models to compare; `--local` only. One entry means the default. */
const models = (arg("--models") ?? process.env["OCR_MODEL"] ?? "")
  .split(",").map((m) => m.trim()).filter(Boolean);
if (models.length > 0 && !local) {
  console.error("--models needs --local: the deployed route takes its model from the server environment.");
  process.exit(1);
}
/** What a run is labelled with when nothing was chosen. */
const sweep = models.length > 0 ? models : [null];

interface Expected {
  items?: number;
  total?: number;
  currency?: string;
  /** Tax added ON TOP of the items; null where the prices already include it. */
  taxAmount?: number | null;
  /** A discount applying to the WHOLE bill, as a positive number. */
  billDiscount?: number | null;
  /** Item names read off the photo by eye. Scored as a set, not in order. */
  itemDescriptions?: string[];
}

interface OcrItem {
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

interface Row {
  name: string;
  language: string;
  /** The model that read it, in a --models sweep; null for a single-model run. */
  model: string | null;
  /** Set when the route asked a second model; says whether its answer was used. */
  secondOpinion: string | null;
  /** Item names as returned, so runs can be compared against each other. */
  descriptions: string[];
  /** Names matched against the hand-read truth, when there is any. */
  namesOk: number | null;
  /** Names a diner would recognise — exact or within a letter or two. */
  namesClose: number | null;
  namesTotal: number | null;
  ms: number;
  items: number;
  sum: number;
  currency: string | null;
  maxQuantity: number;
  taxAmount: number | null;
  billDiscount: number | null;
  expected?: Expected;
  itemsOk: boolean | null;
  totalOk: boolean | null;
  taxOk: boolean | null;
  discountOk: boolean | null;
  error?: string;
}

/** Language tag from the filename prefix, so scores can be split by script. */
function languageOf(name: string): string {
  const match = /^([a-z]{2})[-_]/i.exec(name);
  return match ? match[1]!.toLowerCase() : "??";
}

function loadExpected(name: string): Expected | undefined {
  const path = join(EXPECTED, `${basename(name, extname(name))}.json`);
  if (!existsSync(path)) return undefined;
  return JSON.parse(readFileSync(path, "utf8")) as Expected;
}



/**
 * Loose comparison for an item name.
 *
 * A receipt's own punctuation is not what is being tested — the model writing
 * "ספרייט זירו" where the paper has "ספרייט ז'ירו" has read the item correctly.
 * Quoting marks, whitespace and case are stripped; the letters are not.
 */
/**
 * Hebrew final letters, folded to their ordinary forms for comparison.
 *
 * ך ם ן ף ץ are the same letters as כ מ נ פ צ, written differently at the end of
 * a word. Receipts are inconsistent about them, and on a thermal printout the
 * difference is often half a millimetre of smudged ink — so scoring it reports
 * failures that are not real and hides the ones that are.
 */
const FINAL_FORMS: Record<string, string> = {
  "\u05DA": "\u05DB", // ך -> כ
  "\u05DD": "\u05DE", // ם -> מ
  "\u05DF": "\u05E0", // ן -> נ
  "\u05E3": "\u05E4", // ף -> פ
  "\u05E5": "\u05E6", // ץ -> צ
};

function normalizeName(value: string): string {
  return value
    .replace(/[\u0022\u0027\u05F3\u05F4\u2018\u2019\u201C\u201D`]/g, "")
    .replace(/[\u05DA\u05DD\u05DF\u05E3\u05E5]/g, (c) => FINAL_FORMS[c] ?? c)
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Did the scan get the tax right?
 *
 * null means the fixture does not pin tax, so nothing is scored. A pinned null
 * is a real expectation: the receipt's prices already include its tax, and the
 * app adds taxAmount on top of the items, so returning a figure there bills the
 * tax twice. Treat 0 and null alike — neither adds anything to the bill.
 */
function scoreTax(got: number | null, expected: Expected | undefined): boolean | null {
  if (!expected || !Object.prototype.hasOwnProperty.call(expected, "taxAmount")) return null;
  const want = expected.taxAmount;
  if (want == null) return got == null || got === 0;
  return got != null && Math.abs(got - want) <= 0.01;
}

/**
 * Did the scan get a WHOLE-BILL discount right?
 *
 * Scored the same way as tax: only when the fixture pins the key, and a pinned
 * null is a real expectation. It needs its own column because a dropped
 * bill-level discount does not show up anywhere else — the items are all
 * correct and sum to the printed subtotal, so count and total both pass while
 * the diners are overcharged by the whole discount.
 */
function scoreDiscount(got: number | null, expected: Expected | undefined): boolean | null {
  if (!expected || !Object.prototype.hasOwnProperty.call(expected, "billDiscount")) return null;
  const want = expected.billDiscount;
  if (want == null) return got == null || got === 0;
  return got != null && Math.abs(got - want) <= 0.01;
}

/** Edit distance between two strings, by code point. */
function editDistance(a: string, b: string): number {
  const x = [...a], y = [...b];
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[y.length]!;
}

/** How alike two names are, 0 to 1, after the same normalising as an exact match. */
function nameSimilarity(a: string, b: string): number {
  const x = normalizeName(a), y = normalizeName(b);
  const longest = Math.max([...x].length, [...y].length);
  return longest === 0 ? 1 : 1 - editDistance(x, y) / longest;
}

/**
 * The bar for "a diner would recognise this as their dish".
 *
 * Exact matching counts `טורטליני גבינת פטריות` for `טורטליני גבינות פטריות` —
 * one letter — as exactly as wrong as `תפריט ילדים` ("kids' menu") for
 * `סורבה יוזו` ("yuzu sorbet"). Only the second stops someone finding their
 * line on the bill, and a model change should be judged on that.
 *
 * Why 0.8, from every non-exact Hebrew name in the 2026-09-24 gpt-4o run:
 *   - 0.85-0.95: all the same dish, misspelt by a letter or two
 *     (גבינת/גבינות, קרם/קרמו, קטן/קופ, לקס/קסק).
 *   - 0.78 and below: a different dish, or unreadable — with one borderline
 *     case, אפאש סמאש for אפל סמאש at 0.78, deliberately left out.
 *   - A wrong dish is NOT always far off. טורטליני ריקוטה for טורטליני שייטל,
 *     ricotta for shiitake, scores 0.73 because the two share a word. That is
 *     why the bar is not lower.
 * 0.8 sits in the empty gap between 0.78 and 0.85. Re-check it if a new model
 * produces names that land inside that gap.
 */
const CLOSE_NAME = 0.8;

/** How many expected names came back close enough to recognise, matched one-to-one. */
function closeNames(got: string[], want: string[]): number {
  const pool = [...got];
  let matched = 0;
  for (const w of want) {
    let best = -1, bestScore = 0;
    pool.forEach((g, i) => {
      const score = nameSimilarity(g, w);
      if (score > bestScore) { bestScore = score; best = i; }
    });
    if (best >= 0 && bestScore >= CLOSE_NAME) {
      matched++;
      pool.splice(best, 1);
    }
  }
  return matched;
}

/** How many of the expected names came back, compared as a set. */
function matchNames(got: string[], want: string[]): number {
  const pool = got.map(normalizeName);
  let matched = 0;
  for (const name of want.map(normalizeName)) {
    const at = pool.indexOf(name);
    if (at !== -1) { pool.splice(at, 1); matched++; }
  }
  return matched;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]!;
}

const pad = (s: string | number, w: number) => String(s).padEnd(w);
const padL = (s: string | number, w: number) => String(s).padStart(w);

let _openai: OpenAI | null = null;
function openaiClient(): OpenAI {
  if (_openai) return _openai;
  const envPath = join(here, "..", ".env.local");
  if (!process.env["AI_INTEGRATIONS_OPENAI_API_KEY"] && existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }
  const baseURL = process.env["AI_INTEGRATIONS_OPENAI_BASE_URL"];
  const apiKey = process.env["AI_INTEGRATIONS_OPENAI_API_KEY"];
  if (!baseURL || !apiKey) {
    console.error("--local needs AI_INTEGRATIONS_OPENAI_BASE_URL and AI_INTEGRATIONS_OPENAI_API_KEY.");
    console.error(`Put them in ${envPath} (gitignored), one per line, or export them.`);
    process.exit(1);
  }
  _openai = new OpenAI({ baseURL, apiKey });
  return _openai;
}

interface ScanResult {
  ms: number;
  items: OcrItem[];
  currency: string | null;
  taxAmount: number | null;
  billDiscount: number | null;
  /** The route's X-OCR-Second-Opinion header: whether a second model was asked, and how it went. */
  secondOpinion?: string | null;
}

/**
 * The whole scan the route makes — the same function, so the uncropped read,
 * the second opinion and the names reading all run exactly as on the server.
 * Settings come from the same environment variables the route reads, with the
 * route's defaults; `--models` replaces only the main reader.
 */
/**
 * --app-size: the photo as the app sends it — upright, at most 1800 pixels
 * wide, JPEG at 0.85 (mobile ScanContext). The fixtures are camera originals,
 * up to 2.7 MB; preparing one of those took up to 35 s on Replit, 2026-09-30,
 * which no real scan ever meets.
 */
async function asTheAppSends(photo: Buffer): Promise<Buffer> {
  if (!process.argv.includes("--app-size")) return photo;
  const sharp = (await import("sharp")).default;
  const img = sharp(photo, { failOn: "none" }).rotate();
  const meta = await img.metadata();
  const upright = (meta.orientation ?? 1) >= 5 ? { w: meta.height ?? 0, h: meta.width ?? 0 } : { w: meta.width ?? 0, h: meta.height ?? 0 };
  return (upright.w > 1800 ? img.resize({ width: 1800 }) : img).jpeg({ quality: 85 }).toBuffer();
}

async function scanLocally(file: string, model: string | null): Promise<ScanResult> {
  const env = (name: string, fallback: string) => (process.env[name] ?? fallback).trim();
  const second = env("OCR_SECOND_MODEL", "gpt-5.4");
  const startedAt = Date.now();
  const { bill, notes } = await scanReceipt(openaiClient(), await asTheAppSends(readFileSync(join(RECEIPTS, file))), {
    // Keep in step with the route's defaults, or --local scores a different reader.
    model: model ?? env("OCR_MODEL", "gemini-3.5-flash:none"),
    fallbackModel: ["", "off"].includes(env("OCR_FALLBACK_MODEL", "gpt-5.4")) ? null : env("OCR_FALLBACK_MODEL", "gpt-5.4"),
    secondModel: second === "" || second === "off" ? null : second,
    secondEffort: env("OCR_SECOND_EFFORT", "low") as Effort,
    names: parseNamesReaders(env("OCR_NAMES", "gemini-3.5-flash:none,claude-sonnet-5")),
    budgetMs: Number(env("OCR_BUDGET_MS", "17000")),
    namesBudgetMs: Number(env("OCR_NAMES_BUDGET_MS", "14000")),
    spelling: parseNamesReaders(env("OCR_SPELLING", "claude-opus-5"))[0] ?? null,
    headerCrop: env("OCR_HEADER_CROP", "on") !== "off",
  });
  const ms = Date.now() - startedAt;
  return {
    ms,
    items: bill.items as unknown as OcrItem[],
    currency: bill.currency,
    taxAmount: bill.taxAmount,
    billDiscount: bill.billDiscount,
    secondOpinion: describeNotes((name) => notes[name] ?? null),
  };
}

/** The route's X-OCR-* notes, shortened for one line of the report. */
function describeNotes(get: (name: string) => string | null): string | null {
  return [
    get("X-OCR-Uncropped") ? `whole:${get("X-OCR-Uncropped")}` : null,
    get("X-OCR-Second-Opinion") ? `2nd:${get("X-OCR-Second-Opinion")}` : null,
    get("X-OCR-Names") ? `names:${get("X-OCR-Names")}` : null,
    get("X-OCR-Spelling") ? `spell:${get("X-OCR-Spelling")}` : null,
    get("X-OCR-Recovered") ? `recovered:${get("X-OCR-Recovered")}` : null,
    get("X-OCR-Reordered") ? `reordered:${get("X-OCR-Reordered")}` : null,
    get("X-OCR-Fallback") ? `fallback:${get("X-OCR-Fallback")}` : null,
    get("X-OCR-Hedge") ? `hedge:${get("X-OCR-Hedge")}` : null,
    get("X-OCR-Uncropped-Hedge") ? `whole-hedge:${get("X-OCR-Uncropped-Hedge")}` : null,
    get("X-OCR-Uncropped-Fallback") ? `whole-fallback:${get("X-OCR-Uncropped-Fallback")}` : null,
  ].filter(Boolean).join(" ") || null;
}

async function scanOnce(file: string, model: string | null): Promise<ScanResult> {
  if (local) return scanLocally(file, model);
  const bytes = readFileSync(join(RECEIPTS, file));
  const body = JSON.stringify({
    imageBase64: bytes.toString("base64"),
    fileName: file,
  });

  const startedAt = Date.now();
  const res = await fetch(`${BASE}/api/ocr`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
  const ms = Date.now() - startedAt;

  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);

  const parsed = JSON.parse(text) as { items?: OcrItem[]; currency?: string | null; taxAmount?: number | null; billDiscount?: number | null };
  return {
    ms, items: parsed.items ?? [], currency: parsed.currency ?? null,
    taxAmount: parsed.taxAmount ?? null, billDiscount: parsed.billDiscount ?? null,
    secondOpinion: describeNotes((name) => res.headers.get(name)),
  };
}

async function run(): Promise<void> {
  if (!existsSync(RECEIPTS)) {
    console.error(`No receipts directory at ${RECEIPTS}`);
    process.exit(1);
  }

  let files = readdirSync(RECEIPTS).filter((f) => /\.(jpe?g|png|heic|webp)$/i.test(f));
  if (only) files = files.filter((f) => languageOf(f) === only.toLowerCase());

  if (files.length === 0) {
    console.error(`No receipt images in ${RECEIPTS}${only ? ` for language "${only}"` : ""}.`);
    console.error(`Name them with a language prefix, e.g. he-cafe.jpg, en-diner.jpg`);
    process.exit(1);
  }

  mkdirSync(OUT, { recursive: true });
  console.log(`${files.length} receipt(s) against ${local ? "the model directly (this repo's prompt)" : BASE}, ${repeat} run(s) each\n`);

  const rows: Row[] = [];

  for (const file of files.sort()) {
    const language = languageOf(file);
    const expected = loadExpected(file);

    for (const model of sweep) {
    for (let run = 1; run <= repeat; run++) {
      if (pauseMs > 0) await new Promise((r) => setTimeout(r, pauseMs));
      const label = (model ? `${file} [${model}]` : file) + (repeat > 1 ? ` #${run}` : "");
      try {
        const { ms, items, currency, taxAmount, billDiscount, secondOpinion } = await scanOnce(file, model);
        const sum = Math.round(items.reduce((s, i) => s + (Number(i.total) || 0), 0) * 100) / 100;
        const maxQuantity = items.reduce((m, i) => Math.max(m, Number(i.quantity) || 1), 1);

        // Item count must match exactly. The total is money, so allow a 1c
        // rounding gap and nothing more.
        const itemsOk = expected?.items == null ? null : items.length === expected.items;
        const totalOk = expected?.total == null ? null : Math.abs(sum - expected.total) <= 0.01;
        const taxOk = scoreTax(taxAmount, expected);
        const discountOk = scoreDiscount(billDiscount, expected);

        const descriptions = items.map((i) => String(i.description ?? ""));
        const want = expected?.itemDescriptions;
        rows.push({
          name: label, language, model, secondOpinion: secondOpinion ?? null, ms, items: items.length, sum, currency, maxQuantity, taxAmount, billDiscount, expected, itemsOk, totalOk, taxOk, discountOk,
          descriptions,
          namesOk: want ? matchNames(descriptions, want) : null,
          namesClose: want ? closeNames(descriptions, want) : null,
          namesTotal: want ? want.length : null,
        });
        // The model is part of the name: a sweep otherwise overwrites one model's
        // raw answers with the next model's, and only the last one survives.
        const tag = model ? `.${model.replace(/[^\w.-]/g, "_")}` : "";
        writeFileSync(join(OUT, `${basename(file, extname(file))}${tag}${repeat > 1 ? `-${run}` : ""}.json`), JSON.stringify(items, null, 2));
        process.stdout.write(".");
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        rows.push({ name: label, language, model, secondOpinion: null, ms: 0, items: 0, sum: 0, currency: null, maxQuantity: 1, taxAmount: null, billDiscount: null, expected, itemsOk: null, totalOk: null, taxOk: null, discountOk: null, descriptions: [], namesOk: null, namesClose: null, namesTotal: null, error: message });
        process.stdout.write("!");
      }
    }
    }
  }
  console.log("\n");

  // Per receipt
  // Measured from the header rather than written down, so a new column cannot
  // leave the rule short of the very column that was just added.
  const receiptHeader = pad("receipt", 44) + padL("ms", 7) + padL("items", 7) + padL("sum", 10) +
    padL("cur", 5) + padL("maxQ", 6) + "  count  total    tax   disc  names  close";
  console.log(receiptHeader);
  console.log("-".repeat(receiptHeader.length));
  for (const r of rows) {
    if (r.error) {
      console.log(pad(r.name, 44) + "  ERROR  " + r.error.slice(0, 48));
      continue;
    }
    const flag = (r.ms > BUDGET_MS ? " OVER" : "") + (r.secondOpinion ? `  ${r.secondOpinion}` : "");
    console.log(
      pad(r.name, 44) + padL(r.ms, 7) + padL(r.items, 7) + padL(r.sum.toFixed(2), 10) +
      padL(r.currency ?? "-", 5) + padL(`x${r.maxQuantity}`, 6) +
      padL(r.itemsOk === null ? "-" : r.itemsOk ? "ok" : "MISS", 7) +
      padL(r.totalOk === null ? "-" : r.totalOk ? "ok" : "OFF", 7) +
      padL(r.taxOk === null ? "-" : r.taxOk ? "ok" : "TAX", 7) +
      padL(r.discountOk === null ? "-" : r.discountOk ? "ok" : "DISC", 7) +
      padL(r.namesTotal === null ? "-" : `${r.namesOk}/${r.namesTotal}`, 7) +
      padL(r.namesTotal === null ? "-" : `${r.namesClose}/${r.namesTotal}`, 7) + flag
    );
  }

  // Per language — never blended, so a Hebrew regression cannot hide behind
  // English. And per MODEL within a language: a sweep summarised by language
  // alone averages the candidates together, which hid, for instance, that one
  // model was 21/21 on Hebrew totals and the other 19/21.
  const languageHeader = pad("language", 22) + padL("runs", 6) + padL("p50 ms", 8) + padL("p95 ms", 8) +
    padL("over 20s", 10) + padL("count ok", 10) + padL("total ok", 10) + padL("tax ok", 9) +
    padL("disc ok", 9) + padL("names", 9) + padL("close", 9) + padL("errors", 8);
  console.log("\n" + languageHeader);
  console.log("-".repeat(languageHeader.length));
  const groupOf = (r: Row) => (r.model ? `${r.language} ${r.model}` : r.language);
  const languages = [...new Set(rows.map(groupOf))].sort();
  for (const language of languages) {
    const group = rows.filter((r) => groupOf(r) === language);
    const good = group.filter((r) => !r.error);
    const times = good.map((r) => r.ms);
    const nameTotals = (key: "namesOk" | "namesClose") => {
      const judged = good.filter((r) => r.namesTotal !== null);
      if (judged.length === 0) return "-";
      return `${judged.reduce((s, r) => s + (r[key] ?? 0), 0)}/${judged.reduce((s, r) => s + (r.namesTotal ?? 0), 0)}`;
    };
    const scored = (key: "itemsOk" | "totalOk" | "taxOk" | "discountOk") => {
      const judged = good.filter((r) => r[key] !== null);
      if (judged.length === 0) return "-";
      return `${judged.filter((r) => r[key]).length}/${judged.length}`;
    };
    console.log(
      pad(language, 22) + padL(group.length, 6) + padL(percentile(times, 0.5), 8) + padL(percentile(times, 0.95), 8) +
      padL(good.filter((r) => r.ms > BUDGET_MS).length, 10) + padL(scored("itemsOk"), 10) + padL(scored("totalOk"), 10) +
      padL(scored("taxOk"), 9) + padL(scored("discountOk"), 9) + padL(nameTotals("namesOk"), 9) + padL(nameTotals("namesClose"), 9) +
      padL(group.filter((r) => r.error).length, 8)
    );
  }

  // Run-to-run agreement on item names.
  //
  // This needs no hand-read truth, and it is the sharper signal: a name that
  // changes between two runs of the same bytes was not read off the receipt at
  // all. A name that is wrong the same way every time is at least a misreading
  // of something that is there.
  if (repeat > 1) {
    console.log("\n" + pad("receipt", 44) + padL("name agreement", 16) + "  names that moved");
    console.log("-".repeat(80));
    for (const file of [...new Set(rows.map((r) => r.name.replace(/ #\d+$/, "")))]) {
      const runs = rows.filter((r) => !r.error && r.name.replace(/ #\d+$/, "") === file);
      if (runs.length < 2) continue;
      const first = runs[0]!.descriptions.map(normalizeName);
      const stable = first.filter((name) => runs.every((r) => r.descriptions.map(normalizeName).includes(name)));
      const moved = [...new Set(runs.flatMap((r) => r.descriptions).filter((d) => !stable.includes(normalizeName(d))))];
      console.log(
        pad(file, 44) + padL(`${stable.length}/${first.length}`, 16) +
        "  " + (moved.length === 0 ? "-" : moved.slice(0, 4).join(" | ")),
      );
    }
  }

  const unscored = rows.filter((r) => !r.error && !r.expected).length;
  if (unscored > 0) {
    console.log(`\n${unscored} run(s) had no fixtures/expected/*.json, so only their timing counts.`);
    console.log(`Add one per receipt to score accuracy: { "items": 12, "total": 431.25 }`);
  }
  console.log(`\nRaw model output written to ${OUT}`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
