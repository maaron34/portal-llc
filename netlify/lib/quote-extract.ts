/**
 * The price Chris quoted a customer, read out of his own emails and texts.
 *
 * Chris does not use the CRM's estimator: he prices in his head or his own
 * sheet and writes the number into his reply, in his own words ("Our bid for
 * this scope of work is $23,700", "in the $8,000-$12,000 range", "probably in
 * the ballpark of $15K", two options with a price each). A pattern match cannot
 * read those reliably, so a small model does, and the result is saved on the
 * lead as raw.quoted_estimate for the CRM to show at the top.
 *
 * The newest price wins, except when it only repeats one piece of a longer bid
 * ("the $8,000 for the apron covers the curb"): the full bid stands (repeatsPartOf).
 * "$30,000 instead of $40,000" for one part changes that part only (swapPart).
 *
 * Only Chris's newest words are read: quoted history below a reply is cut, and
 * his standard "send me photos and I can respond with a ballpark" opener has no
 * number in it, so it reads as no quote.
 */

import type { CorrespondenceEntry } from "./lead-db";

const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || "anthropic/claude-haiku-4.5";

export type QuotedEstimate = {
  low: number;
  high: number | null;
  /** The price of each separate piece of work, when he priced more than one; low is the total. */
  parts?: number[];
  /** Short label for the CRM, e.g. "$8,000-$12,000, back patio". */
  summary: string;
  /** Chris's own sentence the number came from. */
  quote: string;
  source: "email" | "text";
  at: string;
  message_id: string;
};

/**
 * Chris's earlier email as quoted inside a customer's reply. Until late
 * October 2026 his sent mail was not captured, so for most leads the only copy
 * of his quote is the history under the customer's answer:
 *   On Tue, Oct 20, 2026 at 3:12 PM Chris Hildebrand <chris@buildwithportal.com> wrote:
 *   > Our quote for this scope of work is $14,850.
 * Returns his quoted words (quote markers removed) up to the next quoted
 * header, which belongs to someone else. Empty when the reply quotes no email
 * from Chris.
 */
export function chrisQuotedPart(body: string): { words: string; sentAt: string | null } {
  const lines = (body || "").replace(/\r\n/g, "\n").split("\n");
  const depth = (l: string) => (l.match(/^(\s*>)*/)?.[0].match(/>/g) || []).length;
  const strip = (l: string) => l.replace(/^(\s*>\s?)+/, "");
  const header = (l: string) => /^(On\s.{4,200}wrote:|From:\s.+)\s*$/i.test(strip(l).trim());
  const isChris = (l: string) => /chris\s+hildebrand|chris@buildwithportal\.com|portal concrete/i.test(l);
  const empty = { words: "", sentAt: null };

  for (let i = 0; i < lines.length; i++) {
    // Gmail wraps a long "On ... wrote:" header over two lines.
    const wrapped = i + 1 < lines.length && /^\s*On\s/i.test(strip(lines[i])) && !/wrote:\s*$/i.test(lines[i]) && /wrote:\s*$/i.test(lines[i + 1]);
    const head = wrapped ? `${lines[i]} ${strip(lines[i + 1])}` : lines[i];
    if (!header(head) || !isChris(head)) continue;

    const start = wrapped ? i + 2 : i + 1;
    const d = depth(lines[i]);
    let sentAt = dateIn(strip(head));
    // Outlook puts the date on its own "Sent:" line under "From:".
    if (!sentAt && /^\s*From:/i.test(strip(head))) {
      const sent = lines.slice(start, start + 4).map(strip).find((l) => /^\s*(Sent|Date):/i.test(l));
      if (sent) sentAt = dateIn(sent.replace(/^\s*(Sent|Date):\s*/i, ""));
    }
    // Gmail quotes his email one level deeper than the header ("> ..."); an
    // Outlook top-post copies it unmarked. Lines shallower than his block are
    // the customer writing between his lines, never his words.
    // Any line one level deeper means his block is marked, even when the
    // customer typed a line of their own right under the header.
    const blockEnd = lines.slice(start).findIndex((l, k, all) => header(l) || (/^\s*On\s/i.test(strip(l)) && /wrote:\s*$/i.test(all[k + 1] || "")));
    const block = blockEnd < 0 ? lines.slice(start) : lines.slice(start, start + blockEnd);
    const want = block.some((l) => l.trim() && depth(l) > d) ? d + 1 : d;
    const out: string[] = [];
    const rest = lines.slice(start);
    for (let j = 0; j < rest.length; j++) {
      const line = rest[j];
      // The next quoted header, possibly wrapped over two lines, is someone else's.
      const next = rest[j + 1];
      if (next !== undefined && /^\s*On\s/i.test(strip(line)) && !/wrote:\s*$/i.test(line) && /wrote:\s*$/i.test(next)) break;
      if (header(line) && depth(line) <= want) break;
      if (!line.trim()) {
        out.push("");
        continue;
      }
      if (depth(line) < want) continue;
      if (header(line)) break;
      out.push(strip(line));
    }
    const words = out.join("\n").trim().slice(0, 4000);
    return words ? { words, sentAt } : empty;
  }
  return empty;
}

/**
 * The date in a quoted-email header, as ISO, or null. Handles Gmail ("On Tue,
 * Oct 20, 2026 at 3:12 PM"), Apple Mail ("On 20 Oct 2026, at 15:12"), and
 * Outlook's "Sent: Tuesday, October 20, 2026 3:12 PM". The headers carry no
 * zone, and Chris writes from Seattle, so the time is read as Seattle time.
 */
export function dateIn(s: string): string | null {
  const MON = "(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?";
  const time = "(?:,?\\s+(?:at\\s+)?(\\d{1,2}):(\\d{2})\\s*([AP]M)?)?";
  const mdy = s.match(new RegExp(`${MON}\\s+(\\d{1,2}),?\\s+(\\d{4})${time}`, "i"));
  const dmy = s.match(new RegExp(`(\\d{1,2})\\s+${MON},?\\s+(\\d{4})${time}`, "i"));
  let mon: string, day: number, year: number, hh: number, mm: number, ap: string | undefined;
  if (mdy) [mon, day, year, hh, mm, ap] = [mdy[1], +mdy[2], +mdy[3], +(mdy[4] ?? 12), +(mdy[5] ?? 0), mdy[6]];
  else if (dmy) [mon, day, year, hh, mm, ap] = [dmy[2], +dmy[1], +dmy[3], +(dmy[4] ?? 12), +(dmy[5] ?? 0), dmy[6]];
  else return null;
  const m = "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(mon.slice(0, 3).toLowerCase()) / 3;
  if (ap) hh = (hh % 12) + (/p/i.test(ap) ? 12 : 0);
  const asUtc = Date.UTC(year, m, day, hh, mm);
  if (!Number.isFinite(asUtc)) return null;
  return new Date(asUtc - seattleOffsetMinutes(new Date(asUtc)) * 60_000).toISOString();
}

/** Seattle's offset from UTC in minutes on that date (-420 in summer, -480 in winter). */
export function seattleOffsetMinutes(d: Date): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", timeZoneName: "shortOffset" })
    .formatToParts(d)
    .find((p) => p.type === "timeZoneName")?.value;
  const m = name?.match(/GMT([+-]\d{1,2})(?::(\d{2}))?/);
  return m ? +m[1] * 60 + Math.sign(+m[1]) * +(m[2] || 0) : -480;
}

/** Messages to read, newest first: Chris's outbound emails and texts only. */
export const MAX_MESSAGES = 6;

/** Chris's new text only: cut quoted replies and forwarded history. */
export function ownWords(body: string): string {
  const lines = (body || "").replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (/^On .{4,200}wrote:\s*$/i.test(t)) break;
    if (/^-{2,}\s*(Original Message|Forwarded message)/i.test(t)) break;
    if (/^From:\s.+/i.test(t) && out.some((l) => l.trim())) break;
    if (t.startsWith(">")) continue;
    out.push(line);
  }
  return out.join("\n").trim().slice(0, 4000);
}

const SYSTEM = `You read one message a concrete contractor (Chris, Portal Concrete in Seattle) sent a customer, and list every price he gives for the customer's job.

Reply with JSON only:
{"prices": [{"amount": number, "to": number|null, "kind": "work"|"choice"|"extra"|"total"}], "quote": string|null}

Rules:
- A price is a dollar figure Chris gives for this customer's job: a bid, an estimate, a ballpark, or a fee he charges (his own fee to handle a city permit counts). "$15K" is 15000. For a range ("$8,000-$12,000"), amount is the low end and to is the high end; otherwise to is null. "$20,000+" is amount 20000, to null.
- kind "work": the job, or one separate piece of it with its own price ("first scope", "second scope", a numbered breakdown, a patio and a driveway, a footing and mounting). The customer could have all the pieces done, so they stay "work" even if he calls them options.
- kind "choice": one of several versions of the same job, where picking one means not picking the others: "Option 1" and "Option 2", repair or replace, a plain or a fancier finish, part of the job or all of it ("if we only do the lower stairs", "if we did both sections, the total would be"). When an option has its own total, list only that total.
- kind "extra": something optional on top of the job: "an additional $1,000", "another $2,500 for a finished look", an upgrade, or a permit fee offered beside a construction price.
- kind "total": a total he wrote for all the pieces of work together.
- Leave out: a deposit, a payment or receipt, a price per unit when he also gives the job's price, a fee someone else charges (the city, an engineer), and a price for something other than this customer's job. If nothing is left, prices is [].
- quote: Chris's sentence that contains the main price, copied exactly, under 160 characters.
- Never invent a number that is not in the message.`;

/** The model call failed (timeout, HTTP error, unreadable answer): unknown, not "no quote". */
export const FAILED = "failed" as const;

const HAS_FIGURE = /\$\s?\d|\d\s?k\b|\d{1,3}(,\d{3})+|\d\s?(dollars|bucks)\b/i;

export async function extractQuote(
  text: string,
  opts: { timeoutMs?: number; onRaw?: (answer: string) => void } = {}
): Promise<(Omit<QuotedEstimate, "source" | "at" | "message_id"> & { pieces?: number[]; swap?: Swap }) | null | typeof FAILED> {
  const key = process.env.OPENROUTER_API_KEY;
  // No dollar figure at all means no quote; skip the model call. A bare number is
  // a phone, an address or a time ("1030 or 1045" once read as a price range):
  // Chris has never written a price without a "$" or a "K".
  if (!key || !HAS_FIGURE.test(text)) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), opts.timeoutMs ?? 8000);
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OPENROUTER_MODEL,
        max_tokens: 500,
        temperature: 0,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: text },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      console.error("quote-extract OpenRouter error:", res.status, (await res.text()).slice(0, 200));
      return FAILED;
    }
    const data = await res.json();
    const raw = data?.choices?.[0]?.message?.content;
    opts.onRaw?.(String(raw));
    const match = typeof raw === "string" ? raw.match(/\{[\s\S]*\}/) : null;
    if (!match) return FAILED;
    const answer = withoutReplaced(JSON.parse(match[0]) as Record<string, unknown>, text);
    // The model saw a quote but its figure is not in the message: unread, not
    // "no quote", so an older price is not shown in its place.
    const quote = parseQuote(answer, text);
    if (quote) return { ...quote, pieces: piecesOnly(answer), swap: swapIn(answer, text) };
    return Array.isArray(answer.prices) && answer.prices.some((x) => (x as { kind?: unknown } | null)?.kind !== "extra") ? FAILED : null;
  } catch (err) {
    console.error("quote-extract threw:", err);
    return FAILED;
  } finally {
    clearTimeout(timeout);
  }
}

/** The low end of a range whose thousands are written once: "between $45 and $60,000" -> 45000. */
function shortThousands(text: string): number[] {
  return [...text.matchAll(/\$\s?(\d{1,3})\s*(?:[-–]|to\b|and\b)\s*\$?\s?(\d{1,3})(?:,000\b|\s?k\b)/gi)]
    .filter((m) => Number(m[1]) < Number(m[2]))
    .map((m) => Number(m[1]) * 1000);
}

/**
 * Every amount written in the message, as whole numbers: "$23,700" -> 23700,
 * "$15.5K" -> 15500, "15000 dollars" -> 15000. Each figure is read whole, so a
 * wrong 5000 never matches inside 15000.
 */
export function amountsIn(text: string): Set<number> {
  const out = new Set<number>();
  const re = /(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s?(k\b)?/gi;
  // "$8-12K": the K belongs to both ends.
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s?[-–]\s?\$?(\d+(?:\.\d+)?)\s?k\b/gi)) {
    out.add(Math.round(Number(m[1]) * 1000));
    out.add(Math.round(Number(m[2]) * 1000));
  }
  for (const n of shortThousands(text)) out.add(n);
  for (const m of text.matchAll(re)) {
    const n = Number(`${m[1].replace(/,/g, "")}${m[2] ? `.${m[2]}` : ""}`);
    if (Number.isFinite(n)) out.add(Math.round(m[3] ? n * 1000 : n));
  }
  return out;
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
/** The sentence the model says it copied is really in the message. */
const inText = (quote: string, text: string): boolean => Boolean(quote) && squash(text).includes(squash(quote));

type Price = { amount: number; to: number | null; kind: string };

/**
 * One price for the lead from the prices the model listed. The model only says
 * what each one is; the adding up happens here. Null when there is no price, or
 * when any figure is not written in the message.
 */
export function parseQuote(p: Record<string, unknown>, text: string): Omit<QuotedEstimate, "source" | "at" | "message_id"> | null {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 && v < 10_000_000 ? Math.round(v) : null);
  const written = amountsIn(text);
  const short = shortThousands(text);
  const prices: Price[] = [];
  for (const x of (Array.isArray(p.prices) ? p.prices : []) as Record<string, unknown>[]) {
    let amount = num(x?.amount);
    const to = num(x?.to);
    if (amount == null) return null;
    // "$45 and $60,000" read as 45 means 45,000.
    if (amount < 1000 && to != null && to >= 1000 && short.includes(amount * 1000)) amount *= 1000;
    if (!written.has(amount)) {
      // A total the model worked out itself: the pieces are added up below.
      if (x.kind === "total") continue;
      return null;
    }
    prices.push({ amount, to: to != null && to > amount && written.has(to) ? to : null, kind: String(x.kind) });
  }
  const of = (kind: string) => prices.filter((x) => x.kind === kind);
  const sum = (ns: number[]) => ns.reduce((s, n) => s + n, 0);
  const work = of("work");
  const total = of("total").at(-1);
  // Choices are alternatives, so they show as cheapest to dearest.
  const choices = of("choice");
  const base = total?.amount ?? sum(work.map((x) => x.amount));
  const most = Math.max(0, ...choices.map((x) => x.to ?? x.amount));
  let low: number, high: number | null;
  let parts: number[] | undefined;
  // One choice below the job's own price is an add-on or a price he turned down,
  // not another way to do the job.
  if (choices.length > 1 || (choices.length === 1 && most > base)) {
    // The job itself can be the third choice: "all 35 stairs is $19,000; only
    // the upper ones $15,500; only the lower ones $11,500".
    const single = choices.length === 1 || base > most ? (total ? [total] : work.length === 1 ? work : []) : [];
    const all = [...choices, ...single];
    low = Math.min(...all.map((x) => x.amount));
    high = Math.max(...all.map((x) => x.to ?? x.amount));
  } else if (total || work.length) {
    // A total Chris wrote wins over ours, since it may carry a discount.
    low = base;
    high = total ? total.to : sum(work.map((x) => x.to ?? x.amount));
    if (work.length > 1 && work.every((x) => x.to == null)) parts = work.map((x) => x.amount);
  } else if (choices.length) {
    low = choices[0].amount;
    high = choices[0].to;
  } else return null;
  if (high != null && high <= low) high = null;
  const money = (n: number) => `$${n.toLocaleString("en-US")}`;
  const quote = typeof p.quote === "string" ? p.quote.trim().slice(0, 200) : "";
  const label = high != null ? `${money(low)}-${money(high)}` : money(low);
  return {
    low,
    high,
    ...(parts ? { parts } : {}),
    summary: parts ? `${label} for ${parts.length} parts (${parts.map(money).join(" + ")})` : label,
    // One part's sentence would not explain a total.
    quote: !parts && inText(quote, text) ? quote : "",
  };
}

/** The prices of separate pieces of work, when the message gives nothing else: no total for the job and no choice. */
export function piecesOnly(p: Record<string, unknown>): number[] | undefined {
  const main = ((Array.isArray(p.prices) ? p.prices : []) as { amount?: unknown; to?: unknown; kind?: unknown }[]).filter((x) => x?.kind !== "extra");
  return main.length && main.every((x) => x.kind === "work" && x.to == null && typeof x.amount === "number") ? main.map((x) => Math.round(x.amount as number)) : undefined;
}

/**
 * Chris answering a question about one piece of a bid, not sending a new one: the
 * newer message has fewer pieces than the bid and every price in it is one of the
 * bid's. Any new price, a total, a choice, or a message that says the bid changed
 * (CHANGED) replaces the bid: a smaller job must never show its old, larger price.
 */
export function repeatsPartOf(pieces: number[] | undefined, bid: { parts?: number[] }): boolean {
  if (!pieces || !bid.parts || pieces.length >= bid.parts.length) return false;
  return pieces.every((n) => bid.parts!.includes(n));
}
const CHANGED = /\b(revis(ed?|ion|ing)|updated?|new (bid|price|quote|estimate|total)|remov(e|ed|ing) the|without the|leav(e|ing) out|skip(ping)?|instead|only (do|doing)|just (do|doing))\b/i;

/** One part of an earlier bid priced again: the old price, and what the message prices now. */
export type Swap = { old: number; now: number[] };

const REPLACED = /\b(?:instead of|rather than|down from|up from)\s+(?:the\s+|our\s+|my\s+)?(?:(?:original|previous|earlier|prior|first)\s+)?(?:(?:price|bid|quote|estimate)\s+(?:of\s+)?)?(\$\s?\d[\d,]*(?:\.\d+)?(?:\s?k\b)?|\d+(?:\.\d+)?\s?k\b)/gi;

/** The old prices in "$30,000 instead of $40,000" and "down from $40,000". */
export function replacedIn(text: string): number[] {
  return [...text.matchAll(REPLACED)].flatMap((m) => [...amountsIn(m[1].replace(/[,.]+$/, ""))].slice(0, 1));
}

const amountsOf = (p: Record<string, unknown>) => (Array.isArray(p.prices) ? p.prices : []) as { amount?: unknown; to?: unknown; kind?: unknown }[];

/** The model's list without a price the message says is replaced, unless that is all there is. */
function withoutReplaced(p: Record<string, unknown>, text: string): Record<string, unknown> {
  // A price also written elsewhere in the message is current for something else.
  const elsewhere = amountsIn(text.replace(REPLACED, " "));
  const old = replacedIn(text).filter((n) => !elsewhere.has(n));
  if (!old.length) return p;
  const left = amountsOf(p).filter((x) => !old.includes(Number(x?.amount)));
  return left.some((x) => x?.kind !== "extra") ? { ...p, prices: left } : p;
}

const DROPS = /\b(remov(e|ed|ing) the|without the|leav(e|ing) out|skip(ping)?|only (do|doing)|just (do|doing)|no longer|cancel(l?ed|l?ing)?)\b/i;

/**
 * The swap a message makes, or undefined. Not when it prices two pieces of work,
 * gives a total for the whole job, or drops part of the work: then its own price
 * stands.
 */
export function swapIn(p: Record<string, unknown>, text: string): Swap | undefined {
  const old = [...new Set(replacedIn(text))];
  const main = amountsOf(p).filter((x) => x?.kind !== "extra");
  if (old.length !== 1 || DROPS.test(text) || main.some((x) => x.kind === "total") || main.filter((x) => x.kind === "work").length > 1) return undefined;
  return { old: old[0], now: main.flatMap((x) => [x.amount, x.to]).filter((n): n is number => typeof n === "number") };
}

/**
 * The bid with one part's price swapped. A patio priced again at $30,000 "instead
 * of $40,000" took the place of a whole bid that also had a driveway (2026-12-30).
 * Null when the old price is not exactly one part of the bid, or the message
 * prices the other parts too.
 */
export function swapPart<T extends Pick<QuotedEstimate, "low" | "high">>(q: T, swap: Swap, bid: { parts?: number[]; low: number }): (T & Pick<QuotedEstimate, "low" | "high" | "parts" | "summary" | "quote">) | null {
  const parts = bid.parts;
  if (!parts || parts.filter((n) => n === swap.old).length !== 1) return null;
  const others = parts.filter((n) => n !== swap.old);
  // One new price is the swapped part's, even when another part costs the same.
  if (swap.now.length > 1 && swap.now.some((n) => others.includes(n))) return null;
  // The bid's own total can carry a discount, so the change is applied to it.
  const rest = bid.low - swap.old;
  if (rest <= 0) return null;
  const low = rest + q.low;
  const high = q.high != null ? rest + q.high : null;
  const money = (n: number) => `$${n.toLocaleString("en-US")}`;
  const now = high == null ? parts.map((n) => (n === swap.old ? q.low : n)) : undefined;
  return {
    ...q,
    low,
    high,
    parts: now,
    summary: high != null ? `${money(low)}-${money(high)}` : `${money(low)} for ${parts.length} parts (${now!.map(money).join(" + ")})`,
    // One part's sentence would not explain the total.
    quote: "",
  };
}

/** A message time as a number: emails carry a "-06:00" offset and texts a "Z", so the strings do not sort. No date sorts last. */
export const when = (at: string | undefined): number => Date.parse(at || "") || 0;

/**
 * The newest quote in Chris's messages, reading at most MAX_MESSAGES of his
 * emails and texts newest first, or the full bid it repeats one piece of. Null
 * when none of them carries a price.
 */
export async function latestQuote(entries: CorrespondenceEntry[], opts: { onRaw?: (answer: string) => void } = {}): Promise<QuotedEstimate | null | typeof FAILED> {
  // Chris's own messages, plus his earlier emails as quoted in customers'
  // replies, newest first.
  const candidates = entries
    .flatMap((e) => {
      if (!(e.body || "").trim()) return [];
      if (e.direction === "out" && (e.type === "email" || e.type === "text")) return [{ e, words: ownWords(e.body), at: e.at }];
      if (e.direction === "in" && e.type === "email") {
        // Dated by when Chris sent it, not by the reply: a late reply to an
        // old email must not outrank a newer price.
        const { words, sentAt } = chrisQuotedPart(e.body);
        // An unreadable date sorts last rather than taking the reply's date.
        return words ? [{ e, words, at: sentAt || "" }] : [];
      }
      return [];
    })
    .sort((a, b) => when(b.at) - when(a.at))
    // Every reply in a thread quotes the same email again; read it once.
    .filter((c, i, all) => all.findIndex((o) => squash(o.words) === squash(c.words)) === i);
  type Candidate = (typeof candidates)[number];
  // An unreadable date stays empty: quote-extract then saves it only when the
  // lead has no price yet, so it never outranks a dated one.
  const saved = ({ e, at }: Candidate, q: Exclude<Awaited<ReturnType<typeof extractQuote>>, null | typeof FAILED>): QuotedEstimate => {
    const quote: QuotedEstimate & { pieces?: number[]; swap?: Swap } = { ...q, source: e.type === "text" ? "text" : "email", at, message_id: e.id };
    delete quote.pieces;
    delete quote.swap;
    if (!quote.parts) delete quote.parts;
    return quote;
  };
  // The price that stands as of candidates[from]: its own, or the full bid it repeats
  // a piece of. That bid is itself the one standing at the time, so a bid Chris has
  // since revised is never brought back.
  // The whole look-back reads at most MAX_MESSAGES more; messages with no figure in
  // them cost nothing and do not count.
  let lookedBack = 0;
  const standing = async (from: number): Promise<QuotedEstimate | null | typeof FAILED> => {
    for (let i = from; i < candidates.length && (from === 0 ? i < MAX_MESSAGES : lookedBack < MAX_MESSAGES); i++) {
      if (from > 0 && HAS_FIGURE.test(candidates[i].words)) lookedBack++;
      const q = await extractQuote(candidates[i].words, opts);
      // A message that could not be read stops the scan: an older price must not
      // stand in for a newer one nobody has read yet.
      if (q === FAILED) return FAILED;
      if (!q) continue;
      const older = candidates.slice(i + 1);
      if (q.swap && older.some((o) => amountsIn(o.words).has(q.swap!.old))) {
        const bid = await standing(i + 1);
        if (bid === FAILED) return FAILED;
        const whole = bid && swapPart(q, q.swap, bid);
        return saved(candidates[i], whole || q);
      }
      // Look back only when an older message has one of these figures in it, and never
      // from a message that says the bid changed.
      if (q.pieces && !CHANGED.test(candidates[i].words) && older.some((o) => q.pieces!.some((n) => amountsIn(o.words).has(n)))) {
        const bid = await standing(i + 1);
        if (bid === FAILED) return FAILED;
        if (bid && repeatsPartOf(q.pieces, bid)) return bid;
      }
      return saved(candidates[i], q);
    }
    return null;
  };
  return standing(0);
}
