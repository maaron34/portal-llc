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
type Invoice = { number?: unknown; total?: unknown; balance?: unknown };

/** Under this a balance is QuickBooks rounding. Same as MIN_OWED in portal-ops src/lib/triage.ts. */
const MIN_OWED = 5;

const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]).filter((x) => x && typeof x === "object") : []);
const payments = (raw: Raw): Payment[] => list<Payment>((raw?.customer as { payments?: unknown } | null | undefined)?.payments);
const invoices = (raw: Raw): Invoice[] => list<Invoice>(raw?.invoices);

/** Changes whenever a payment, an invoice or a balance does. Empty when QuickBooks has nothing on the lead. */
export function moneyPrint(raw: Raw): string {
  return [
    ...payments(raw).map((p) => `p${String(p.date)}:${Number(p.amount) || 0}`),
    ...invoices(raw).map((i) => `i${String(i.number)}:${Number(i.total) || 0}:${Number(i.balance) || 0}`),
  ]
    .sort()
    .join(",");
}

/** What is still owed on each invoice, without the bills Chris wrote off. */
function openBalances(raw: Raw): number[] {
  const gone = (raw?.written_off as { invoices?: unknown } | null | undefined)?.invoices;
  const off = new Set(Array.isArray(gone) ? gone.map(String) : []);
  return invoices(raw)
    .filter((i) => !off.has(String(i.number)))
    .map((i) => Number(i.balance) || 0)
    .filter((b) => b >= MIN_OWED);
}

export type Money = { price: number; paid: number; owed: number; paidInFull: boolean; partPaid: boolean };

export function moneyOn(raw: Raw): Money {
  const pays = payments(raw);
  const total = (raw?.customer as { total_paid?: unknown } | null | undefined)?.total_paid;
  const paid = typeof total === "number" ? total : pays.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const price = typeof raw?.pandadoc_amount === "number" ? raw.pandadoc_amount : 0;
  const owed = openBalances(raw).reduce((s, b) => s + b, 0);
  // The CRM's own rule (portal-ops triage.ts paidInFull): 95% of the PandaDoc
  // price, or with no price on file a deposit and a later payment.
  const covered = price > 0 ? paid >= price * 0.95 : pays.length >= 2;
  return { price, paid, owed, paidInFull: covered && owed === 0, partPaid: price > 0 && paid > 0 && paid < price * 0.95 };
}

export const dollars = (n: number): string =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** The totals said outright, so the model does not have to add them up. Null when QuickBooks has nothing. */
export function moneyLine(raw: Raw): string | null {
  if (!moneyPrint(raw)) return null;
  const m = moneyOn(raw);
  const got = `${dollars(m.paid)} received${m.price > 0 ? ` against the ${dollars(m.price)} price before tax` : ""}`;
  const owed = m.owed > 0 ? `${dollars(m.owed)} still owed on open invoices` : "nothing owed on any invoice sent so far";
  const verdict = m.paidInFull ? "Paid in full." : m.partPaid ? "NOT paid in full." : "";
  return `QuickBooks totals: ${got}; ${owed}. ${verdict}`.trim();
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
  const lastAt = Math.max(-Infinity, ...(lead.correspondence ?? []).filter((e) => !(e.direction === "out" && e.source === "quo-auto")).map((e) => new Date(e.at).getTime()).filter(Number.isFinite));
  // On a job Chris marked completed, an old thread has no next step left in it:
  // one card asked whether a start date from two months back had happened.
  const settled = done && now.getTime() - lastAt > RECENT_MS;
  if (parsed.action !== "closed" && parsed.action !== "collect_payment" && !settled) return parsed;

  const to = (action: Parsed["action"], next_step: string): Parsed => ({ ...parsed, action, next_step, visit_at: null, evidence: null, suggest_stage: null });
  if (m.owed > 0) {
    if (parsed.action === "collect_payment" && amountsAreOwed(parsed.next_step, lead.raw, m.owed)) return parsed;
    return to("collect_payment", `${dollars(m.owed)} still owed in QuickBooks. Follow up on the invoice.`);
  }
  if (m.paidInFull) return parsed.action === "closed" ? parsed : to("closed", `Paid in full in QuickBooks (${dollars(m.paid)}).`);
  if (m.partPaid) {
    // Chris takes half up front, so one part payment is the deposit and the job is
    // waiting for its date, not short of money (Michael, 2026-12-26). He marks a job
    // completed himself, or the reader quoted the thread saying the work is done:
    // only then is the rest due, and no invoice for it is open.
    const one = payments(lead.raw).length === 1;
    return done || (parsed.evidence && parsed.suggest_stage === "completed")
      ? { ...to("collect_payment", `${one ? `Only the ${dollars(m.paid)} deposit` : `Only ${dollars(m.paid)}`} is in QuickBooks. Send the final invoice or record the payment.`), evidence: parsed.evidence }
      : to("schedule_job", `${one ? `${dollars(m.paid)} deposit received` : `${dollars(m.paid)} received so far`}. Set the work date.`);
  }
  // No price on file, so whether this is all of it is Chris's to say.
  if (parsed.action === "closed") return parsed;
  const got = m.paid > 0 ? `${dollars(m.paid)} received. ` : "";
  return done ? to("closed", `${got}Nothing owed in QuickBooks.`) : to("collect_payment", `${got}Nothing owed in QuickBooks. If the work is done, send the final invoice.`);
}
