/**
 * The next step on a lead, in Chris's terms: what he has to do now, or what he
 * is waiting on, read from the conversation by a small model. The CRM shows it
 * as one line on the lead and sorts leads by it (Your move, Visits, Waiting),
 * replacing statuses that only said who sent the last message (Michael,
 * 2026-10-30: "less important how many messages sent vs. what the next action
 * is").
 *
 * The model only labels; it never changes a lead's stage. It may suggest one
 * ("signed", "booked", "lost"), which the CRM offers Chris as a one-tap button.
 * Each result is tied to the newest message it read (based_on), so the CRM can
 * tell a current answer from one a newer message has overtaken.
 */

import type { CorrespondenceEntry, LeadRow } from "./lead-db";
import { billKind, enforceMoney, enforceNoRecord, moneyLine, moneyPrint, unsigned } from "./lead-money";
import { arrivals, arrivalsLine, askedAgain, endsOnVisit, isToPartner, partnerName, photosIn, priceAsked, promisedCall, saidNo, saidToPartner, shortSeattleDay, signedOff, unanswered, unsaidDate, unsaidPermit, withoutPartnerMail, type Arrival } from "./lead-next-rules";
import { isPartnerEmail, isPartnerToCustomer } from "./portal-self";
import { ownWords, seattleOffsetMinutes } from "./quote-extract";

const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || "anthropic/claude-haiku-4.5";

export const ACTIONS = ["call_back", "reply", "schedule", "schedule_job", "estimate", "visit_booked", "collect_payment", "waiting", "closed"] as const;
export type NextAction = (typeof ACTIONS)[number];
export const STAGE_HINTS = ["signed", "booked", "completed", "lost"] as const;

export type LeadNext = {
  action: NextAction;
  next_step: string;
  /** ISO time of a booked site visit, only with action visit_booked. */
  visit_at: string | null;
  /** The customer's or Chris's words the label rests on, copied from the thread. */
  evidence: string | null;
  suggest_stage: (typeof STAGE_HINTS)[number] | null;
  /**
   * The newest message read and a fingerprint of the request text; the CRM
   * ignores a result a newer message has overtaken, and lead-next drops one a
   * merged form submission overtook. money is QuickBooks as the model saw it, so
   * next-sweep can tell when a payment has overtaken the card.
   */
  based_on: { id: string | null; at: string | null; request: string; money?: string };
  at: string;
  model: string;
};

/** Messages a person wrote or a call that happened; Quo's automatic texts left out. */
export function realEntries(entries: CorrespondenceEntry[]): CorrespondenceEntry[] {
  return entries
    .filter((e) => !(e.direction === "out" && e.source === "quo-auto"))
    .filter((e) => Number.isFinite(new Date(e.at).getTime()))
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

export const MAX_MESSAGES = 8;

const seattle = (iso: string): string =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

const DAY_MS = 86_400_000;
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** A Seattle calendar day as a plain UTC midnight (so date maths ignores daylight saving). */
function seattleDay(t: Date): Date {
  const [y, m, d] = t.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
const dayLabel = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });

/**
 * Weekday-and-date pairs the model can copy instead of working out. The card
 * writer put "Fri Dec 12" on a Friday visit when Friday was Dec 11, and
 * "Thursday Dec 12" when Thursday was Dec 10 (Lance Hammer, Diane Smith, 2026-12-09).
 */
export function calendarLine(now = new Date()): string {
  const today = seattleDay(now).getTime();
  const days: string[] = [];
  for (let i = -7; i <= 21; i++) days.push((i === 0 ? "TODAY " : "") + dayLabel(new Date(today + i * DAY_MS)));
  return `Calendar (Seattle): ${days.join(", ")}`;
}

// Whole words only, and no bare "sat" or "sun": "I sat in the sun" names no day.
const DAY_WORD = "(mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|saturday|sunday)";
// "Tuesday the 15th", "Thursday, 12/17", "Fri Dec 11": the writer gave the date.
const DATED = "(?![.,]*\\s*\\(?(?:the\\s+)?(?:\\d{4}-\\d|\\d{1,2}\\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\\d{1,2}\\/\\d|\\d{1,2}(?:st|nd|rd|th)\\b|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?\\s+\\d))";

/**
 * What "next week" and a weekday mean in one message, counted from the day it
 * was written. Weeks run Monday to Sunday, so "next week" written on a Saturday
 * starts two days later. The model picked the week after, and two jobs showed
 * one week late (2026-12-26). A day that could mean either week is left out.
 */
export function dateNote(words: string, at: string): string {
  // "Tuesday last week", "the week after next": counted from somewhere else.
  if (/\b(last week|week after|weeks? from|following week|after next)\b/i.test(words)) return "";
  const day = seattleDay(new Date(at));
  const plus = (n: number) => new Date(day.getTime() + n * DAY_MS);
  const toNextMonday = 7 - ((day.getUTCDay() + 6) % 7);
  const notes = new Map<string, string>();
  const nextWeek = /\bnext week\b/i.test(words);
  if (nextWeek) notes.set("next week", `${dayLabel(plus(toNextMonday))} to ${dayLabel(plus(toNextMonday + 6))}`);
  const re = new RegExp(`(\\bnext week,?\\s+(?:on\\s+)?)?(?:\\b(last|past|since|next)\\s+)?\\b${DAY_WORD}\\b${DATED}(,?\\s+(?:of\\s+)?next week\\b)?`, "gi");
  for (const m of words.matchAll(re)) {
    const [, before, lead, word, after] = m;
    if (/^(last|past|since)$/i.test(lead || "")) continue;
    const ahead = (WEEKDAYS.indexOf(word.slice(0, 3).toLowerCase()) - day.getUTCDay() + 7) % 7;
    const inNextWeek = ahead === 0 ? 7 : ahead >= toNextMonday ? ahead : ahead + 7;
    const saysNextWeek = nextWeek && Boolean(before || after);
    // "Next Thursday" on a Monday, or a day named beside "next week", can mean either week.
    const unsure = ahead === 0 ? !/^next$/i.test(lead || "") : ahead < toNextMonday && (Boolean(lead) || nextWeek);
    // "Tuesday this week", written on a Saturday, is a day already gone.
    const gone = ahead >= toNextMonday && /\bthis week\b/i.test(words) && !nextWeek;
    if (gone || (unsure && !saysNextWeek)) continue;
    notes.set(word, dayLabel(plus(saysNextWeek || ahead === 0 ? inNextWeek : ahead)));
  }
  return [...notes].map(([w, d]) => `; "${w}" = ${d}`).join("");
}

/** The day in the calendar window with this weekday, nearest to the date given. */
function nearestWithWeekday(wd: number, near: Date, now: Date): Date | null {
  const start = seattleDay(now).getTime() - 7 * DAY_MS;
  let best: Date | null = null;
  for (let i = 0; i <= 28; i++) {
    const d = new Date(start + i * DAY_MS);
    if (d.getUTCDay() !== wd) continue;
    if (!best || Math.abs(d.getTime() - near.getTime()) < Math.abs(best.getTime() - near.getTime())) best = d;
  }
  return best;
}

/** "Fri Dec 12" when Friday is Dec 11 becomes "Fri Dec 11": the weekday is what was agreed. */
export function fixWeekdayDates(text: string, now = new Date()): string {
  const today = seattleDay(now);
  return text.replace(/\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat)([a-z]*),? (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)([a-z]*\.?) (\d{1,2})\b/g, (all, wd, wdRest, mon, _monRest, day) => {
    const w = WEEKDAYS.indexOf(wd.toLowerCase());
    // The year that puts the date nearest today: "Fri Jan 1" read on Dec 30 is next year's.
    const y = today.getUTCFullYear();
    const stated = [y - 1, y, y + 1]
      .map((yr) => new Date(Date.UTC(yr, MONTHS.indexOf(mon.toLowerCase()), Number(day))))
      .reduce((a, b) => (Math.abs(b.getTime() - today.getTime()) < Math.abs(a.getTime() - today.getTime()) ? b : a));
    if (stated.getUTCDay() === w) return all;
    const fixed = nearestWithWeekday(w, stated, now);
    if (!fixed || Math.abs(fixed.getTime() - stated.getTime()) > 3 * DAY_MS) return all;
    const [, m2, d2] = dayLabel(fixed).split(/,? /);
    return `${wd}${wdRest} ${m2} ${d2}`;
  });
}

const MONTH = "(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?";
const WEEKDAY = "(?:(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*,? )?";
const shortDay = (d: Date) => dayLabel(d).replace(",", "");

/**
 * "today" and "tomorrow" on a card are wrong a day later, and a card rebuilt from
 * an old message copied its "today": "Call at noon today (Thu Dec 17)" on Dec 30.
 * The date goes in instead: the one written beside the word, else the day the
 * message that used the word means, else today's.
 */
export function datedWords(step: string, entries: CorrespondenceEntry[], now = new Date()): string {
  const near = `${WEEKDAY}${MONTH} \\d{1,2}(?:st|nd|rd|th)?`;
  const word = "\\b(today|tomorrow|tonight)\\b(?!['\u2019]s)";
  let out = step
    .replace(new RegExp(`${word},? ?\\(?(${near})\\b\\)?`, "gi"), (_all, _w, date) => date)
    .replace(new RegExp(`(${near})\\b,? ?\\(${word}\\)`, "gi"), (_all, date) => date);
  const today = seattleDay(now).getTime();
  const said = realEntries(entries).slice(-MAX_MESSAGES).filter((e) => e.type !== "call");
  out = out.replace(new RegExp(word, "gi"), (w: string) => {
    const plus = /tomorrow/i.test(w) ? DAY_MS : 0;
    // The days people's own "today" and "tomorrow" meant, newest last.
    const means = said.flatMap((e) => [...ownWords(e.body || "").matchAll(new RegExp(word, "gi"))].map((m) => ({ w: m[1].toLowerCase(), day: seattleDay(new Date(e.at)).getTime() + (/tomorrow/i.test(m[1]) ? DAY_MS : 0) })));
    const here = today + plus;
    if (means.some((m) => m.day === here)) return shortDay(new Date(here));
    const same = means.filter((m) => m.w === w.toLowerCase()).at(-1);
    return shortDay(new Date(same ? same.day : here));
  });
  return out;
}

const COMING: NextAction[] = ["call_back", "schedule", "schedule_job"];
/** Words before a date that make it history, not the day the step is for. */
const HISTORY = /\b(received|paid|sent|signed|answered|asked|called|wrote|replied|texted|emailed|since|missed|visited|met|finished|opened|quoted|requested|left|accepted|approved|agreed)\b[^.;:]*$/i;

/**
 * A call, visit or work day whose date is behind us says so. Nobody rebuilt these
 * cards for weeks, so they read as if the day were still ahead (2026-12-30). A
 * booked visit is left alone: the CRM already handles the day after it.
 */
export function markPassed(step: string, action: NextAction, now = new Date()): string {
  if (!COMING.includes(action) || /\b(passed|past|overdue|was (set|scheduled|due)|next week)\b/i.test(step)) return step;
  const today = seattleDay(now);
  const days: number[] = [];
  const add = (mon: number, day: number, plus = 0) => {
    // The year that puts the date nearest today.
    const t = [-1, 0, 1].map((y) => Date.UTC(today.getUTCFullYear() + y, mon, day)).reduce((a, b) => (Math.abs(b - today.getTime()) < Math.abs(a - today.getTime()) ? b : a));
    days.push(t + plus * DAY_MS);
  };
  const re = new RegExp(`(week of (?:${WEEKDAY})?)?\\b${MONTH} (\\d{1,2})(?:st|nd|rd|th)?\\b(?:\\s*(?:-|\u2013|to|or|and|&)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*(?::|am\\b|pm\\b)))?`, "gi");
  for (const m of step.matchAll(re)) {
    // "Dec 4, or reschedule after Jan 2": the second date is not the day itself.
    if (HISTORY.test(step.slice(0, m.index)) || /\b(after|reopens?)\s+(?:[a-z]+\s+)?$/i.test(step.slice(0, m.index))) continue;
    add(MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()), Number(m[4] && Number(m[4]) > Number(m[3]) && Number(m[4]) <= 31 ? m[4] : m[3]), m[1] ? 6 : 0);
  }
  if (!days.length || Math.max(...days) >= today.getTime()) return step;
  return `Date passed: ${step}`;
}

/**
 * What the card is read from. On a partner's own lead (an outside engineer), the
 * emails that partner sent Portal's customers are someone else's job, so they and a
 * request made from one are left out.
 */
export function ownThread<T extends Pick<LeadRow, "email" | "name" | "message">>(lead: T, entries: CorrespondenceEntry[]): { lead: T; entries: CorrespondenceEntry[]; partnerOnly: boolean } {
  if (!isPartnerEmail(lead.email)) return { lead, entries, partnerOnly: false };
  const other = (body: string | null | undefined) => isPartnerToCustomer(body || "", lead.email || "", lead.name);
  const kept = entries.filter((e) => !(e.direction === "in" && e.type === "email" && other(e.body)));
  const message = other(lead.message) ? null : lead.message;
  return { lead: { ...lead, message }, entries: kept, partnerOnly: !message && !realEntries(kept).length };
}

/** The thread as the model reads it: oldest first, newest words only, dated in Seattle time. */
export function transcript(lead: Pick<LeadRow, "created_at" | "message" | "stage" | "name" | "raw">, entries: CorrespondenceEntry[], now = new Date(), got: Arrival[] = [], partner: string | null = null): string {
  const lines: string[] = [];
  lines.push(`Today: ${seattle(now.toISOString())} (Seattle time)`);
  lines.push(calendarLine(now));
  lines.push(`Lead: ${lead.name || "unknown"}, came in ${seattle(lead.created_at)}, CRM stage "${lead.stage}"`);
  const quoted = (lead.raw?.quoted_estimate as { summary?: unknown } | undefined)?.summary;
  if (typeof quoted === "string") lines.push(`Price Chris quoted: ${quoted}`);
  const contract = lead.raw?.pandadoc_amount;
  // "quoted" means the customer only opened the agreement. Called a signed price here, it
  // became "paid in full" and "Contract signed" on a card (2026-12-30).
  if (typeof contract === "number" && contract > 0) lines.push(`${unsigned(lead) ? "Agreement price, NOT signed yet, only opened" : "Signed contract price"} (PandaDoc, before tax): $${contract.toLocaleString("en-US")}`);
  // QuickBooks payments, so the model can tell a deposit from payment in full.
  const pays = (lead.raw?.customer as { payments?: { date?: unknown; amount?: unknown }[] } | undefined)?.payments;
  if (Array.isArray(pays) && pays.length) {
    const list = pays
      .filter((x) => typeof x?.amount === "number")
      .map((x) => `$${(x.amount as number).toLocaleString("en-US", { maximumFractionDigits: 2 })} on ${String(x.date)}`);
    if (list.length) lines.push(`Payments received (QuickBooks, include tax): ${list.join(", ")}`);
  }
  const invs = lead.raw?.invoices as { number?: unknown; date?: unknown; total?: unknown; balance?: unknown }[] | undefined;
  if (Array.isArray(invs) && invs.length) {
    const list = invs.map((x) => `#${String(x.number)}${{ deposit: " (deposit)", final: " (project complete)", none: "" }[billKind(lead.raw, x) ?? "none"]} on ${String(x.date)}: $${Number(x.total).toLocaleString("en-US")} (still owed $${Number(x.balance).toLocaleString("en-US")})`);
    lines.push(`QuickBooks invoices: ${list.join("; ")}`);
  }
  const totals = moneyLine(lead.raw);
  if (totals) lines.push(totals);
  if (lead.message) {
    // A repeat form submission is appended to the end of the request, so keep the end.
    const m = lead.message.replace(/\s+/g, " ").trim();
    lines.push(`Request from the form: ${m.length > 900 ? `${m.slice(0, 300)} ... ${m.slice(-600)}` : m}`);
  }
  // The reader gets words only, so it waited on photos the customer had already sent (2026-12-31).
  const received = arrivalsLine(got);
  if (received) lines.push(received);
  lines.push("");
  const recent = realEntries(entries).slice(-MAX_MESSAGES);
  if (!recent.length) lines.push("(No messages yet.)");
  for (const e of recent) {
    const who = e.direction === "out" ? "Chris" : e.type === "email" && isToPartner(e.body, partner) ? `Customer to ${partner}, an outside engineer, not to Chris` : "Customer";
    const kind = e.type === "call" ? "call" : e.type === "voicemail" ? "voicemail" : e.type === "note" ? "note" : e.type;
    const words = e.type === "call" ? e.body : ownWords(e.body || "").replace(/\s+/g, " ").slice(0, 700);
    lines.push(`[${seattle(e.at)}${dateNote(words || "", e.at)}] ${who} (${kind}): ${words || "(no text)"}`);
  }
  // Said outright, because the model has read Chris's answer as still owed: Dan
  // Bertolet's card said "Reply" for 6 days after Chris sent the price and
  // answered both of Dan's questions (2026-11-01).
  const last = recent.at(-1);
  if (last && last.direction === "out" && last.type !== "call") {
    lines.push("");
    lines.push(`The last message is Chris's (${seattle(last.at)}). The customer has not written since.`);
  }
  return lines.join("\n");
}

const SYSTEM = `You help Chris, owner of a small concrete contractor in Seattle (one crew), see the next step on each customer lead. You read the lead and its recent messages and say what happens next.

Reply with JSON only:
{"action": "...", "next_step": "...", "visit_at": "YYYY-MM-DDTHH:MM" | null, "evidence": "..." | null, "suggest_stage": "signed" | "booked" | "completed" | "lost" | null}

action, exactly one:
- "call_back": the customer asked Chris to call them (voicemail or message says call me back, give me a call) and he has not called since.
- "reply": the customer asked a question or sent something and is waiting on Chris's written answer; also a new request Chris has not answered yet.
- "schedule": a site visit (to look at the job and price it) is being arranged but no time is settled. Never for a customer who has accepted a price: the day they set is the work itself.
- "schedule_job": the job is agreed (price accepted, signed, or deposit paid) and the work or pour date needs setting or confirming, or is set and still ahead. When the day is set, next_step says so ("Work starts Tue Nov 3 around 8am.") and never calls it a visit.
- "estimate": Chris has what he needs (visited, or has photos/plans) and owes a price or a revised price.
- "visit_booked": Chris and the customer agreed a specific day AND clock time for him to come look at the job (a site visit or walk-through), and it has not happened yet. A pour, a work day or a start date is not a visit. "I'll try to stop by Friday" or "aiming for tomorrow afternoon" with no agreed time is "schedule", not booked.
- "collect_payment": the work is finished or invoiced and Chris is still owed money (final payment, balance, an invoice not yet paid). Chris's terms are a 50% deposit and the balance on completion.
- "waiting": Chris is waiting on the customer: photos, dimensions, drawings, an address, or their decision on a quote.
- "closed": nothing left to do: Chris declined the job, the customer said no or went elsewhere, or the job is finished AND paid in full.

next_step: one plain sentence, 80 characters at most (hard limit), what Chris should know or do, with the specific detail. Examples: "Can meet Mon or Tue before 3pm. Book the site visit." "Asked you to call back about a retaining wall." "Waiting on photos of the stairs." "Deciding on the $14,000 shed pad quote." "Visit Fri Oct 30 at 4:30pm." Use the customer's details, not generic words. No em dashes.
visit_at: only with "visit_booked": the agreed time in Seattle local time, resolved to a full date using the message dates and the Calendar line. Never invent a time that is not written in the messages. Otherwise null.
If a customer offered times that have all passed, say so ("Offered times have passed. Ask for new ones.").
evidence: the few words from one message your answer rests on, copied exactly (under 120 characters), or null. For "visit_booked" it must include the agreed time as written ("tomorrow around 4:30").
suggest_stage: "signed" or "booked" when the messages show the job is agreed or underway (deposit, start date, pour) but the CRM stage is behind; "completed" when the messages show the work is finished; "lost" when Chris declined or the customer said no; else null.

Rules that are easy to get wrong:
- A site visit that happened means Chris owes an estimate ("estimate"), unless he already sent a price. A site visit is not a signed job; never suggest "signed" or "booked" for it.
- "lost" only when someone said no: Chris declined, or the customer said they hired someone else, cancelled, or do not want the work. A customer postponing ("next spring") is "waiting". A visit Chris missed, or a question he never answered, is his move, not lost.
- "signed"/"booked" only when the customer accepted a price, signed, paid a deposit, or a work date is set.

- When the last message is Chris's and it answers the customer (a price, an answer to their question, a question back to them), the action is "waiting", even if an older customer message asked something. Use "reply" or "estimate" only when the customer wrote after Chris, or Chris's last message promised something he has not sent yet ("I'll send the numbers tomorrow").

- Money: write "paid in full" only when the QuickBooks totals line says "Paid in full." When it says "Final invoice paid.", write that instead. One payment is usually the 50% deposit, with the work still ahead. A payment alone never shows the work is finished; only words in the messages or an invoice marked "(project complete)" do. When the newest invoice is marked "(deposit)", that work is still ahead. Never tell Chris to collect an invoice that shows $0 owed. Never work out an amount owed yourself: the price is before tax and payments include it, so subtracting them is wrong. Use only a "still owed" amount as written.

- Take every weekday and date from the Calendar line. Never work out a weekday or date yourself. "Friday" in a message means the next Friday after that message's date, found in the Calendar line. When the brackets before a message give a date for its words ("next week" = ..., "Tuesday" = ...), use exactly that date.

Read the newest messages most carefully: a later message overrides an earlier one. If the last word is the customer's and asks for something, the action is Chris's. Never invent a date, time or price that is not in the messages.`;

export const FAILED = "failed" as const;

/** Short fingerprint of the request text, to notice a form submission merged in mid-read. */
export function requestPrint(message: string | null | undefined): string {
  const m = message || "";
  let h = 0;
  for (let i = 0; i < m.length; i++) h = (Math.imul(31, h) + m.charCodeAt(i)) | 0;
  return `${m.length}:${(h >>> 0).toString(36)}`;
}

const HOUR_WORD = "(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)";
const CLOCK = new RegExp(
  [
    "\\b\\d{1,2}(:\\d{2})?\\s*(am|pm|a\\.m\\.|p\\.m\\.)",
    "\\b\\d{1,2}:\\d{2}\\b",
    "\\bnoon\\b",
    `\\b${HOUR_WORD}(\\s*(thirty|fifteen|forty-five))?\\s*(o'?clock|am|pm|in the (morning|afternoon|evening))`,
    "\\b\\d{1,2}\\s*(o'?clock|in the (morning|afternoon|evening))",
    // "at four thirty", "around ten"
    `\\b(at|around|by)\\s+(${HOUR_WORD}|\\d{1,2})\\b`,
  ].join("|"),
  "i"
);

/** At most max characters, cut at a word, never mid-word. */
export function clip(s: string, max = 100): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2)).replace(/[\s,;:.-]+$/, "")}\u2026`;
}

// A reply header carries a year with its weekday ("On Wed, Sep 30, 2026 at 9:18 PM"), or "wrote:", or "Sent:".
const HEADER = /\bOn (Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,? [A-Z][a-z]{2,8}\.? \d{1,2},? \d{4}|\bwrote:|^\s*(Sent|Date):/im;

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * The model's quote, only as far as the thread really says it. It sometimes
 * joins two messages ("Friday at 3 o'clock, please. Great. See you then!"), and
 * an agreed visit lost its time that way, so a joined quote keeps the sentence
 * that is there word for word (for a visit, the one with the time in it).
 */
function quoted(evidence: unknown, text: string, needsTime: boolean): string | null {
  if (typeof evidence !== "string" || !evidence.trim()) return null;
  const thread = norm(text);
  if (thread.includes(norm(evidence))) return evidence.trim().slice(0, 160);
  const parts = evidence.split(/(?<=[.!?])\s+|\s*(?:\.{3}|\u2026|\n)\s*/).map((x) => x.trim()).filter((x) => x.length >= 12 && thread.includes(norm(x)));
  return (needsTime ? parts.find((x) => CLOCK.test(x)) : parts[0])?.slice(0, 160) ?? null;
}

/** True when the step gives a clock time and nobody in the thread wrote that hour. */
export function unsaidTime(step: string, text: string): boolean {
  const hours = [...step.matchAll(/\b(\d{1,2})(?::\d{2})?\s*(?:am|pm)\b/gi)].flatMap((m) => (/pm$/i.test(m[0]) && m[1] !== "12" ? [m[1], String(Number(m[1]) + 12)] : [m[1]]));
  if (/\bnoon\b/i.test(step)) hours.push("12");
  if (!hours.length) return false;
  // Messages and the request only, without our own time stamps or a reply header's.
  const said = text
    .split("\n")
    .filter((l) => /^\[|^Request from/.test(l))
    .map((l) => l.replace(/^\[[^\]]*\]/, "").replace(/\bOn [A-Z][a-z]{2,8},? [^<>]{0,40}?\d{1,2}:\d{2}\s*[AP]M/g, ""))
    .join("\n");
  if (new RegExp(`\\b${HOUR_WORD}\\b\\s*(thirty|fifteen|forty-five|o'?clock|am\\b|pm\\b|in the)|\\b(at|around|by)\\s+${HOUR_WORD}\\b|\\bnoon\\b`, "i").test(said)) return false;
  return !hours.some((h) => new RegExp(`\\b${h}(:\\d{2}|\\d{2}\\b)?\\s*(am|pm|a\\.m|p\\.m|o'?clock|-|\u2013|to\\b|or\\b)|\\b(at|around|by|after|before|until|til)\\s+${h}\\b|\\b${h}:?[0-5]\\d\\b`, "i").test(said));
}

/** Validate the model's answer against the thread it read. Null when unusable. */
export function parseNext(p: Record<string, unknown>, text: string, now = new Date()): Omit<LeadNext, "based_on" | "at" | "model"> | null {
  const action = ACTIONS.find((a) => a === p.action);
  if (!action) return null;
  let step = typeof p.next_step === "string" ? p.next_step.replace(/\s*—\s*/g, " - ").replace(/\s+/g, " ").trim() : "";
  if (!step) return null;
  let visit: string | null = null;
  if (action === "visit_booked" && typeof p.visit_at === "string") {
    const m = p.visit_at.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (m) {
      const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
      const t = asUtc - seattleOffsetMinutes(new Date(asUtc)) * 60_000;
      // A visit more than a month back or three months out is a misread.
      if (t > now.getTime() - 30 * 86_400_000 && t < now.getTime() + 90 * 86_400_000) visit = new Date(t).toISOString();
    }
  }
  // The weekday a person wrote beats the date the model worked out: "Friday at
  // 5 o'clock" saved as Saturday Dec 12 (Lance Hammer, 2026-12-09).
  // Only from words the thread really has.
  const ev = quoted(p.evidence, text, action === "visit_booked");
  const evText = (ev ?? "").toLowerCase();
  // Whole weekday words only: "friend" is not Friday.
  const WEEKDAY_WORDS = [/\bsun(day)?\b/, /\bmon(day)?\b/, /\btue(s|sday)?\b/, /\bwed(nesday)?\b/, /\bthu(r|rs|rsday)?\b/, /\bfri(day)?\b/, /\bsat(urday)?\b/];
  const named = WEEKDAY_WORDS.map((re, i) => (re.test(evText) ? i : -1)).filter((i) => i >= 0);
  if (visit && named.length === 1) {
    const local = new Date(new Date(visit).getTime() + seattleOffsetMinutes(new Date(visit)) * 60_000);
    const day = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
    if (day.getUTCDay() !== named[0]) {
      const fixed = nearestWithWeekday(named[0], day, now);
      if (fixed && Math.abs(fixed.getTime() - day.getTime()) <= 3 * DAY_MS) {
        // Same clock time on the corrected day, with that day's own offset (daylight saving).
        const asUtc = Date.UTC(fixed.getUTCFullYear(), fixed.getUTCMonth(), fixed.getUTCDate(), local.getUTCHours(), local.getUTCMinutes());
        visit = new Date(asUtc - seattleOffsetMinutes(new Date(asUtc)) * 60_000).toISOString();
      }
    }
  }
  // A booked visit needs its time written in the thread, quoted as evidence; the
  // model put "2pm" on a visit nobody had set (Paolina, 2026-10-30).
  // An email header's timestamp ("On Wed, Sep 30, 2026 at 9:18 PM ... wrote") is not an agreed time.
  if (visit && !(ev && CLOCK.test(ev) && !HEADER.test(ev))) visit = null;
  // "Booked" without a date it can show is only a visit being arranged.
  const finalAction: NextAction = action === "visit_booked" && !visit ? "schedule" : action;
  const stage = STAGE_HINTS.find((s) => s === p.suggest_stage) ?? null;
  // A visit time on the card that no message names is made up: a card said
  // "Sat at 10am" when nobody had set a day.
  if (finalAction === "schedule" && unsaidTime(step, text)) step = "No visit time is set. Agree on a day and time.";
  return { action: finalAction, next_step: clip(fixWeekdayDates(step, now)), visit_at: visit, evidence: ev, suggest_stage: stage };
}

// Chris's last message promises something he has not sent yet. The apostrophe
// in "we'll" is required ("I'll" may still be typed "Ill"): without it "well" matched, so a bid that
// said "dry well" (CJ Rhone, 2026-11-30) read as a promise and the card kept
// telling Chris to send the quote he had just sent.
export const PROMISE = /\b(i['\u2019]?ll|i will|i['\u2019]?m going to|we['\u2019]ll|we will|will (send|get|have|put|follow)|sending (you|over)|to follow)\b/i;
const OWED_BY_CHRIS: NextAction[] = ["reply", "estimate", "call_back"];

/**
 * The model is told that Chris's answer, sent last, means the lead waits on the
 * customer, and it still says otherwise: Dan Bertolet (2026-11-01) and Tormay B
 * (2026-11-08, "Create detailed estimate" the night Chris wrote "keep me posted
 * on the schedule"). So code enforces it: when the newest real entry is Chris's
 * written message and it promises nothing, "reply", "estimate" and "call_back"
 * become "waiting". A call is not enforced, since Chris may owe a follow-up from it.
 */
export function enforceWaiting(
  parsed: Omit<LeadNext, "based_on" | "at" | "model">,
  entries: CorrespondenceEntry[],
  name: string | null | undefined,
  got: Arrival[] = []
): Omit<LeadNext, "based_on" | "at" | "model"> {
  if (!OWED_BY_CHRIS.includes(parsed.action)) return parsed;
  // Asking again for photos he already has answers nothing: the price is still his to send.
  if (askedAgain(realEntries(entries), got)) return parsed;
  const last = realEntries(entries).at(-1);
  if (!last || last.direction !== "out" || last.type === "call" || last.type === "note") return parsed;
  if (PROMISE.test(ownWords(last.body || ""))) return parsed;
  const first = (name || "").trim().split(/\s+/)[0];
  const day = new Date(last.at).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric" });
  return {
    ...parsed,
    action: "waiting",
    next_step: clip(`You answered ${day}. Waiting on ${first && first.length > 1 ? first : "the customer"}.`),
    suggest_stage: parsed.suggest_stage,
  };
}

/**
 * An accepted job's day is the work, not a site visit. A customer accepted the
 * price and a start day, and the card said "Site visit Tue" (2026-12-26). Once the
 * day passed, the CRM would have asked Chris for an estimate. The model's own
 * "booked" or "signed" on a quoted lead says the job is agreed, so it decides.
 */
export function enforceWorkDay(
  parsed: Omit<LeadNext, "based_on" | "at" | "model">,
  lead: Pick<LeadRow, "stage">
): Omit<LeadNext, "based_on" | "at" | "model"> {
  if (parsed.suggest_stage !== "booked" && parsed.suggest_stage !== "signed") return parsed;
  // "See you then" is Chris's last word, so a set work day has read as waiting on the customer.
  if (parsed.action === "waiting" && /^work (day|starts)\b/i.test(parsed.next_step)) return { ...parsed, action: "schedule_job" };
  if (parsed.action !== "schedule" && parsed.action !== "visit_booked") return parsed;
  // A ballpark sent before a visit leaves the lead at "contacted", and the model
  // has called such visits "booked" too, so a price on record is not enough.
  // It is a visit, and a visit is not a booked job.
  if (lead.stage === "new" || lead.stage === "contacted") return { ...parsed, suggest_stage: null };
  return { ...parsed, action: "schedule_job", visit_at: null, next_step: clip(parsed.next_step.replace(/\b(?:site )?visit\b/i, (w) => (/^[SV]/.test(w) ? "Work day" : "work day"))) };
}

/**
 * An agreement the customer has opened already carries the price, so "send a
 * price" is wrong while it is the last thing on the lead. The model gave that
 * answer on some reads and "opened but not signed" on others (2026-12-30).
 */
export function enforceSentPrice(
  parsed: Omit<LeadNext, "based_on" | "at" | "model">,
  lead: Pick<LeadRow, "stage" | "raw">,
  entries: CorrespondenceEntry[]
): Omit<LeadNext, "based_on" | "at" | "model"> {
  const price = lead.raw?.pandadoc_amount;
  if (parsed.action !== "estimate" || !unsigned(lead) || typeof price !== "number" || price <= 0) return parsed;
  if (realEntries(entries).at(-1)?.source !== "pandadoc") return parsed;
  return { action: "waiting", next_step: `Opened the $${price.toLocaleString("en-US")} agreement but has not signed.`, visit_at: null, evidence: null, suggest_stage: null };
}

type Card = Omit<LeadNext, "based_on" | "at" | "model">;
const WON = ["signed", "deposit_paid", "booked", "completed"];

/**
 * An answer that breaks a rule the thread settles: what to tell the model when it
 * is asked again, whether its second answer will do, and the card to use if not.
 */
export function objection(card: Card, lead: Pick<LeadRow, "stage" | "name" | "raw">, entries: CorrespondenceEntry[], got: Arrival[], now = new Date(), partner: string | null = null): { why: string; ok: (again: Card) => boolean; fix: Card } | null {
  const real = realEntries(entries);
  const last = real.at(-1);
  const first = (lead.name || "").trim().split(/\s+/)[0];
  const who = first.length > 1 ? first : "the customer";
  const base = { visit_at: null, evidence: null, suggest_stage: null };
  const won = WON.includes(lead.stage);

  // 1. Chris promised a call and none is on record: it stays his until one is.
  const call = promisedCall(real);
  if (call && lead.stage !== "completed" && (card.action === "waiting" || (card.action === "closed" && !saidNo(real)))) {
    const on = datedWords(call.words.match(/\b(today|tonight|tomorrow)\b/i)?.[0] ?? "", [{ ...(last as CorrespondenceEntry), at: call.at, type: "text", body: call.words }], now) || dateNote(call.words, call.at).split(" = ")[1]?.split(";")[0].replace(",", "") || "";
    const at = call.words.match(CLOCK)?.[0].trim() ?? "";
    const clock = at && !/^(at|around|by)\b/i.test(at) ? `at ${at}` : at;
    return {
      why: `Chris's last message promised a call ("${call.words}", sent ${shortSeattleDay(call.at)}) and no call is on record since, so this is not waiting on the customer. The action is "call_back". next_step starts with "Call", names the customer, gives the day he promised${on ? ` (${on})` : ""} and the time if he gave one, and says what the call is about.`,
      ok: (again) => again.action === "call_back" && (!on || again.next_step.includes(on.split(" ").slice(-2).join(" "))),
      fix: { ...base, action: "call_back", next_step: clip(["Call", lead.name?.trim() || "the customer", on, clock].filter(Boolean).join(" ") + (on ? "." : `. You said you would on ${shortSeattleDay(call.at)}.`)), evidence: call.words },
    };
  }

  // 2. The photos it waits for are here.
  const photos = photosIn(real, got);
  if (photos && card.action === "waiting" && (/\b(photo|picture|pic|image)s?\b/i.test(card.next_step) || askedAgain(real, got))) {
    return {
      why: `The photos are not missing: the customer's ${photos.what} arrived ${shortSeattleDay(photos.at)} and Chris has not answered about them. This is not waiting on the customer. The action is "estimate" if they want a price, else "reply". next_step says the photos are in and what Chris owes, with the job. Do not add a visit nobody asked for.`,
      ok: (again) => again.action === "estimate" || again.action === "reply",
      fix: { ...base, action: "estimate", next_step: clip(`Photos are in (${shortSeattleDay(photos.at)}). Send ${who} a price.`) },
    };
  }

  // A new price request on a lead that already has a price: the card kept waiting on the old one.
  const asked = card.action === "waiting" && !won ? priceAsked(real, partner) : null;
  if (asked) {
    return {
      why: `The newest message (${shortSeattleDay(asked.at)}) asks for a price and Chris has not answered it, so this is not waiting on the customer. The action is "estimate", or "reply" if Chris needs something first. next_step names the job that newest message asks about.`,
      ok: (again) => again.action === "estimate" || again.action === "reply" || again.action === "schedule",
      fix: { ...base, action: "estimate", next_step: `Asked for a price ${shortSeattleDay(asked.at)}. No answer on record.` },
    };
  }

  // The visit day passed in silence, so nobody knows how it went: the visit stays the next step.
  if (!won && lead.stage !== "lost" && lead.stage !== "quoted" && ["waiting", "estimate", "reply", "closed"].includes(card.action) && endsOnVisit(real, partner) && now.getTime() - new Date((last as CorrespondenceEntry).at).getTime() > 7 * 86_400_000 && !saidNo(real)) {
    return {
      why: `No message says the visit took place: the last one only agrees to it. Do not write that it happened. The action is "schedule", and next_step is "Visit <day and date> at <time>, <address>."`,
      ok: (again) => again.action === "schedule" || again.action === "visit_booked",
      fix: { ...base, action: "schedule", next_step: `The agreed visit has passed with no word since ${shortSeattleDay((last as CorrespondenceEntry).at)}.` },
    };
  }

  // Work cannot be dated on a permit nobody said came through.
  if (unsaidPermit(card.next_step, real)) {
    return {
      why: `No message says a permit was approved or issued. Do not write that it was. Say what the newest messages show is left to do for the permit.`,
      ok: (again) => again.action !== "closed",
      fix: { ...card, visit_at: null, next_step: "Check where the permit stands, then set the work day." },
    };
  }

  // 3. Given up on with no one having said no. Won jobs close on the money, not on a no.
  const gaveUp = card.suggest_stage === "lost" || (card.action === "closed" && card.suggest_stage === null);
  if (gaveUp && !won && lead.stage !== "lost" && real.length && !saidNo(real)) {
    const open = { ...card, suggest_stage: null };
    // An agreement opened and not signed is a price they are deciding on.
    const sent = enforceSentPrice({ ...card, action: "estimate" }, lead, entries);
    if (sent.action === "waiting") return { why: "", ok: () => false, fix: sent };
    // "Got it, thank you" after a price is not the end of it either.
    if (card.action === "closed" && lead.stage === "quoted" && signedOff(real)) return { why: "", ok: () => false, fix: { ...base, action: "waiting", next_step: `Waiting on ${who} to decide on the price.` } };
    if (card.action !== "closed" || signedOff(real)) return { why: "", ok: () => false, fix: open };
    return {
      why: `"closed" and "lost" need a message in which Chris declined or the customer said no, cancelled or chose someone else. Silence, an old lead, a passed deadline and a passed visit day are not a no. If a message does say no, answer the same and copy its exact words as evidence. If none does, the lead is open. When the customer wrote last, Chris owes the answer: "reply", and next_step says what they asked for, without a deadline. When a visit both sides agreed has passed with no word since, "schedule", and next_step is "Visit <day and date> at <time>, <address>." Do not write that the lead is inactive or that the visit did not happen.`,
      ok: (again) => again.action !== "closed" && again.suggest_stage !== "lost",
      fix: last?.direction === "in" ? { ...base, action: "reply", next_step: `Wrote ${shortSeattleDay(last.at)} and has no answer on record.` } : { ...base, action: "waiting", next_step: `No word since you wrote ${shortSeattleDay((last as CorrespondenceEntry).at)}.` },
    };
  }
  return null;
}

/** A visit agreed with the outside engineer is theirs. Chris is not booked for it. */
export function enforcePartnerVisit(card: Card, entries: CorrespondenceEntry[], partner: string | null): Card {
  if (!partner || (card.action !== "visit_booked" && card.action !== "schedule") || !saidToPartner(card.evidence, realEntries(entries), partner)) return card;
  const t = card.visit_at ? new Date(card.visit_at) : null;
  const clock = t?.toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(/\s/g, "").toLowerCase();
  return { ...card, action: "waiting", visit_at: null, suggest_stage: null, next_step: t ? `Waiting on the engineer. ${partner} meets them ${shortDay(seattleDay(t))} at ${clock}.` : `Waiting on the engineer. ${partner} is setting a visit with them.` };
}

export async function readNext(
  row: Pick<LeadRow, "created_at" | "message" | "stage" | "name" | "email" | "raw" | "correspondence"> & Partial<Pick<LeadRow, "photos">>,
  opts: { timeoutMs?: number; now?: Date; onRaw?: (answer: string) => void } = {}
): Promise<LeadNext | typeof FAILED> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return FAILED;
  const now = opts.now ?? new Date();
  const all = Array.isArray(row.correspondence) ? row.correspondence : [];
  const { lead, entries, partnerOnly } = ownThread(row, all);
  // Tied to the newest message on the lead, read or skipped, so the CRM and the sweep see a current card.
  const newest = realEntries(all).at(-1);
  const stamp = { based_on: { id: newest?.id ?? null, at: newest?.at ?? null, request: requestPrint(row.message), money: moneyPrint(row.raw) }, at: now.toISOString(), model: OPENROUTER_MODEL };
  if (partnerOnly) {
    const none = { action: "closed" as const, next_step: "Partner, not a customer job. No next step.", visit_at: null, evidence: null, suggest_stage: null };
    return { ...enforceMoney(none, { ...lead, correspondence: entries }, now), ...stamp };
  }
  const got = arrivals({ photos: row.photos ?? [], raw: row.raw }, all, now);
  const partner = partnerName(entries);
  const text = transcript({ ...lead, message: withoutPartnerMail(lead.message, partner) }, entries, now, unanswered(realEntries(entries), got), partner);

  const ask = async (more: { role: string; content: string }[]): Promise<{ card: Card; said: string } | typeof FAILED> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), opts.timeoutMs ?? 15000);
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: OPENROUTER_MODEL,
          max_tokens: 300,
          temperature: 0,
          messages: [
            { role: "system", content: SYSTEM },
            { role: "user", content: text },
            ...more,
          ],
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        console.error("lead-next OpenRouter error:", res.status, (await res.text()).slice(0, 200));
        return FAILED;
      }
      const data = await res.json();
      const raw = data?.choices?.[0]?.message?.content;
      if (typeof raw === "string") opts.onRaw?.(raw);
      const match = typeof raw === "string" ? raw.match(/\{[\s\S]*\}/) : null;
      const read = match ? parseNext(JSON.parse(match[0]) as Record<string, unknown>, text, now) : null;
      const parsed = read ? enforceMoney(enforceNoRecord(enforceWorkDay(enforceSentPrice(enforceWaiting(enforcePartnerVisit(read, entries, partner), entries, lead.name, got), lead, entries), lead), lead), { ...lead, correspondence: entries }, now) : null;
      if (!parsed) {
        // The answer is the only clue to a failure, and it holds no secrets.
        console.error("lead-next unusable answer:", String(raw).slice(0, 400));
        return FAILED;
      }
      return { card: parsed, said: raw };
    } catch (err) {
      console.error("lead-next threw:", err);
      return FAILED;
    } finally {
      clearTimeout(timeout);
    }
  };

  const answer = await ask([]);
  if (answer === FAILED) return FAILED;
  let card = answer.card;
  const no = objection(card, lead, entries, got, now, partner);
  if (no) {
    // One more try with the reason, so the card keeps the job's details; the plain card when that fails too.
    const again = no.why ? await ask([{ role: "assistant", content: answer.said }, { role: "user", content: `${no.why}\nReply with the JSON only.` }]) : FAILED;
    card = again !== FAILED && no.ok(again.card) && !unsaidDate(again.card.next_step, text) && !objection(again.card, lead, entries, got, now, partner) ? again.card : no.fix;
  }
  return { ...card, next_step: clip(markPassed(datedWords(card.next_step, entries, now), card.action, now)), ...stamp };
}
