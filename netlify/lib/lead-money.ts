/**
 * What QuickBooks says about a lead, read from what the daily sync
 * (portal-qbo-customers.py) keeps on it: raw.customer (payments) and
 * raw.invoices (balances).
 *
 * Two uses. moneyPrint tells next-sweep that money moved since the card was
 * written: a payment is not a message, so nothing else rebuilt the card, and 12
 * cards still asked Chris to collect or confirm money he had (daily CRM check,
 * 2026-12-26). enforceMoney keeps the rebuilt card to what QuickBooks shows: a
 * plain re-read that day called a job "complete and paid in full" with half its
 * price on record, which files the job under Done.
 */
import type { CorrespondenceEntry } from "./lead-db";
import type { LeadNext } from "./lead-next";

type Raw = Record<string, unknown> | null | undefined;
type Payment = { date?: unknown; amount?: unknown };
type Invoice = { number?: unknown; date?: unknown; total?: unknown; balance?: unknown; kind?: unknown };

/** Under this a balance is QuickBooks rounding. Same as MIN_OWED in portal-ops src/lib/triage.ts. */
const MIN_OWED = 5;

const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]).filter((x) => x && typeof x === "object") : []);
const payments = (raw: Raw): Payment[] => list<Payment>((raw?.customer as { payments?: unknown } | null | undefined)?.payments);
const invoices = (raw: Raw): Invoice[] => list<Invoice>(raw?.invoices);

/** What Chris billed: his own call in the CRM, else the label on the invoice. */
export function billKind(raw: Raw, i: Invoice): "deposit" | "final" | null {
  const said = (raw?.bill_kind as Record<string, unknown> | null | undefined)?.[String(i.number ?? "")] ?? i.kind;
  return said === "deposit" || said === "final" ? said : null;
}

/**
 * Where the work stands, by Chris's own invoice labels ("- deposit",
 * "- project complete"), or null when they do not settle it. A customer can have
 * two jobs, so the newest invoice decides, and one finished job does not finish
 * another whose deposit came in before it. The same rule is in
 * portal-ops src/lib/triage.ts (workByInvoice); change both together.
 */
export function workByInvoice(raw: Raw): "finished" | "ahead" | null {
  const all = invoices(raw).map((i) => ({ date: String(i.date ?? ""), kind: billKind(raw, i) }));
  const newest = all.reduce((m, x) => (x.date > m ? x.date : m), "");
  const labelled = all.filter((x) => x.kind).sort((a, b) => a.date.localeCompare(b.date) || String(a.kind).localeCompare(String(b.kind)));
  // Each finished invoice closes one deposit before it, never one that came later.
  let open = 0;
  for (const x of labelled) open = x.kind === "deposit" ? open + 1 : Math.max(0, open - 1);
  const last = labelled.at(-1);
  // A newer invoice with no label may be the final one, or a new job.
  if (!last || last.date !== newest) return null;
  if (last.kind === "deposit") return "ahead";
  return open === 0 ? "finished" : null;
}

/** Changes whenever a payment, an invoice, its label or a balance does. Empty when QuickBooks has nothing on the lead. */
export function moneyPrint(raw: Raw): string {
  return [
    ...payments(raw).map((p) => `p${String(p.date)}:${Number(p.amount) || 0}`),
    ...invoices(raw).map((i) => `i${String(i.number)}:${Number(i.total) || 0}:${Number(i.balance) || 0}:${billKind(raw, i) ?? ""}@${String(i.date)}`),
  ]
    .sort()
    .join(",");
}

/** What is still owed on each invoice, without the bills Chris wrote off. */
function openBalances(raw: Raw, list = invoices(raw)): number[] {
  const gone = (raw?.written_off as { invoices?: unknown } | null | undefined)?.invoices;
  const off = new Set(Array.isArray(gone) ? gone.map(String) : []);
  return list
    .filter((i) => !off.has(String(i.number)))
    .map((i) => Number(i.balance) || 0)
    .filter((b) => b >= MIN_OWED);
}

export type Money = { price: number; paid: number; owed: number; work: "finished" | "ahead" | null; paidInFull: boolean; partPaid: boolean; writtenOff: boolean };

export function moneyOn(raw: Raw): Money {
  const pays = payments(raw);
  const total = (raw?.customer as { total_paid?: unknown } | null | undefined)?.total_paid;
  const paid = typeof total === "number" ? total : pays.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const price = typeof raw?.pandadoc_amount === "number" ? raw.pandadoc_amount : 0;
  const owed = openBalances(raw).reduce((s, b) => s + b, 0);
  const work = workByInvoice(raw);
  // The CRM's own rule (portal-ops triage.ts paidInFull): Chris's invoice label;
  // without one, 95% of the PandaDoc price, or with no price on file a deposit
  // and a later payment.
  const short = price > 0 && paid < price * 0.95;
  const covered = work ? work === "finished" : price > 0 ? !short : pays.length >= 2;
  const off = (raw?.written_off as { invoices?: unknown } | null | undefined)?.invoices;
  return { price, paid, owed, work, paidInFull: covered && owed === 0, partPaid: paid > 0 && (work ? work === "ahead" : short), writtenOff: Array.isArray(off) && off.length > 0 };
}

/** The deposit on the work ahead: the newest deposit invoice, so an earlier job's payments stay out of it. */
function depositPaid(raw: Raw): number {
  const last = invoices(raw).filter((i) => billKind(raw, i) === "deposit").sort((a, b) => String(a.date).localeCompare(String(b.date))).at(-1);
  return last ? (Number(last.total) || 0) - (Number(last.balance) || 0) : 0;
}

/** All in, said only as far as the record goes: a bill Chris wrote off was not paid, and a deposit booked under another name leaves the total short of the price. */
const allPaid = (m: Money): string => (m.writtenOff ? "Nothing more owed" : m.price > 0 && m.paid < m.price * 0.95 ? "Final invoice paid" : "Paid in full");

export const dollars = (n: number): string =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** The totals said outright, so the model does not have to add them up. Null when QuickBooks has nothing. */
export function moneyLine(raw: Raw): string | null {
  if (!moneyPrint(raw)) return null;
  const m = moneyOn(raw);
  const got = `${dollars(m.paid)} received${m.price > 0 ? ` against the ${dollars(m.price)} price before tax` : ""}`;
  const owed = m.owed > 0 ? `${dollars(m.owed)} still owed on open invoices` : "nothing owed on any invoice sent so far";
  const verdict = m.paidInFull ? `${allPaid(m)}.` : m.partPaid ? "NOT paid in full." : "";
  const work = m.work === "finished" ? "Chris's invoice says the work is finished." : m.work === "ahead" ? "Chris's newest invoice is a deposit, so that work is still ahead." : "";
  return [`QuickBooks totals: ${got}; ${owed}.`, work, verdict].filter(Boolean).join(" ");
}

type Parsed = Omit<LeadNext, "based_on" | "at" | "model">;

/** A completed job's card is about its money unless someone wrote this recently. */
const RECENT_MS = 14 * 86_400_000;

/** Every dollar figure in the line is a balance QuickBooks shows as open. */
function amountsAreOwed(line: string, raw: Raw, owed: number): boolean {
  const open = [owed, ...openBalances(raw)];
  const said = (line.match(/\$\s?\d[\d,]*(\.\d+)?|\d[\d,]*(\.\d+)?(?= dollars)/gi) ?? []).map((a) => Number(a.replace(/[$,\s]/g, "")));
  return said.every((a) => open.some((b) => Math.abs(a - b) < 1));
}

/**
 * The card may not contradict QuickBooks. "closed" on a job means finished and
 * paid, and the CRM files it under Done on that word alone, so it is refused
 * while money is missing. "collect_payment" is refused when nothing is owed,
 * and may not name an amount QuickBooks does not: told to collect on a
 * half-paid job, the model subtracted a payment with tax from a price without
 * it and asked for the difference on a paid invoice (2026-12-26). When it is
 * all in, the CRM already shows the job as Done whatever its card says, and the
 * card claims only that it is paid, never that the work is finished.
 */
export function enforceMoney(parsed: Parsed, lead: { stage: string; raw?: Raw; correspondence?: Pick<CorrespondenceEntry, "at" | "direction" | "source">[] | null }, now = new Date()): Parsed {
  // A lead that ended in a no stays that way whatever was paid.
  if (!moneyPrint(lead.raw) || parsed.suggest_stage === "lost" || lead.stage === "lost") return parsed;
  const m = moneyOn(lead.raw);
  const done = lead.stage === "completed";
  // A set work day does not hide a deposit still unpaid: the card says both.
  const due = openBalances(lead.raw, invoices(lead.raw).filter((i) => billKind(lead.raw, i) === "deposit")).reduce((s, b) => s + b, 0);
  if (parsed.action === "schedule_job" && due > 0) return { ...parsed, action: "collect_payment", next_step: `${dollars(due)} deposit not paid yet. ${parsed.next_step}` };
  const lastAt = Math.max(-Infinity, ...(lead.correspondence ?? []).filter((e) => !(e.direction === "out" && e.source === "quo-auto")).map((e) => new Date(e.at).getTime()).filter(Number.isFinite));
  // On a job Chris marked completed, an old thread has no next step left in it:
  // one card asked whether a start date from two months back had happened.
  // So does a job Chris billed as finished.
  // A visit still ahead is a next step, however long ago it was agreed.
  const visitAhead = parsed.action === "visit_booked" && new Date(parsed.visit_at ?? NaN).getTime() > now.getTime();
  const settled = !visitAhead && (done || m.work === "finished") && now.getTime() - lastAt > RECENT_MS;
  if (parsed.action !== "closed" && parsed.action !== "collect_payment" && !settled) return parsed;

  const to = (action: Parsed["action"], next_step: string): Parsed => ({ ...parsed, action, next_step, visit_at: null, evidence: null, suggest_stage: null });
  if (m.owed > 0) {
    if (parsed.action === "collect_payment" && amountsAreOwed(parsed.next_step, lead.raw, m.owed)) return parsed;
    return to("collect_payment", `${dollars(m.owed)} still owed in QuickBooks. Follow up on the invoice.`);
  }
  if (m.paidInFull) return parsed.action === "closed" ? parsed : to("closed", `${allPaid(m)} in QuickBooks (${dollars(m.paid)}).`);
  if (m.partPaid) {
    // Chris takes half up front, so one part payment on a job still ahead is the
    // deposit and the job needs its date (Michael, 2026-12-26). On finished work the
    // same half can be the final payment with the deposit never recorded, so the card
    // asks him to check and never to send another invoice.
    const deposit = m.work === "ahead" ? depositPaid(lead.raw) : payments(lead.raw).length === 1 ? m.paid : 0;
    return done || (parsed.evidence && parsed.suggest_stage === "completed")
      ? { ...to("collect_payment", `${dollars(m.paid)} received${m.price > 0 ? ` of ${dollars(m.price)} plus tax` : ""}. Check for a missing payment.`), evidence: parsed.evidence }
      : to("schedule_job", `${deposit > 0 ? `${dollars(deposit)} deposit received` : `${dollars(m.paid)} received so far`}. Set the work date.`);
  }
  // No price on file, so whether this is all of it is Chris's to say.
  if (parsed.action === "closed") return parsed;
  const got = m.paid > 0 ? `${dollars(m.paid)} received. ` : "";
  return done ? to("closed", `${got}Nothing owed in QuickBooks.`) : to("collect_payment", `${got}Nothing owed in QuickBooks. If the work is done, send the final invoice.`);
}

/** PandaDoc shows the agreement sent or opened, not signed, and the lead is not past that stage. */
export function unsigned(lead: { stage: string; raw?: Raw }): boolean {
  return ["new", "contacted", "quoted"].includes(lead.stage) && lead.raw?.pandadoc_status !== undefined && lead.raw.pandadoc_status !== "signed";
}

const SAYS_PAID = /(?<!\b(?:not|until|once|when|if|isn't|isn\u2019t|never) (?:yet |been |it is |it's )?)\b(paid in full|fully paid|paid off|(complete|completed|finished|done) and paid)\b/i;
const SAYS_DONE = /\b(job|work|project|pour)\b[^.]{0,30}\b(complete|completed|finished|done)\b/i;

/**
 * With nothing from QuickBooks on the lead, the card may not say it was paid, nor
 * that the work is finished unless a message says so. A visit agreed two months
 * earlier and an unsigned agreement were read as "Job complete and paid in full"
 * (2026-12-30), and "closed" files the lead under Done. A lead Chris marked
 * completed or lost himself is left as he set it.
 */
export function enforceNoRecord(parsed: Parsed, lead: { stage: string; raw?: Raw }): Parsed {
  if (moneyPrint(lead.raw) || parsed.suggest_stage === "lost" || lead.stage === "completed" || lead.stage === "lost") return parsed;
  const shown = parsed.suggest_stage === "completed" && Boolean(parsed.evidence);
  if (!SAYS_PAID.test(parsed.next_step) && !(SAYS_DONE.test(parsed.next_step) && parsed.action === "closed" && !shown)) return parsed;
  if (shown) return { ...parsed, action: "collect_payment", next_step: "The work looks finished. No payment in QuickBooks yet.", visit_at: null };
  const to = (action: Parsed["action"], next_step: string): Parsed => ({ action, next_step, visit_at: null, evidence: null, suggest_stage: null });
  if (["new", "contacted", "quoted"].includes(lead.stage)) {
    const price = lead.raw?.pandadoc_amount;
    return to("waiting", `${unsigned(lead) ? `${typeof price === "number" && price > 0 ? `${dollars(price)} agreement` : "Agreement"} not signed. ` : ""}No payment on record.`);
  }
  return to("schedule_job", "No payment in QuickBooks yet. Check where this job stands.");
}
