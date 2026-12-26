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

export type Money = { price: number; paid: number; owed: number; paidInFull: boolean; partPaid: boolean };

export function moneyOn(raw: Raw): Money {
  const pays = payments(raw);
  const total = (raw?.customer as { total_paid?: unknown } | null | undefined)?.total_paid;
  const paid = typeof total === "number" ? total : pays.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const price = typeof raw?.pandadoc_amount === "number" ? raw.pandadoc_amount : 0;
  // Bills Chris wrote off are not owed.
  const gone = (raw?.written_off as { invoices?: unknown } | null | undefined)?.invoices;
  const off = new Set(Array.isArray(gone) ? gone.map(String) : []);
  const owed = invoices(raw)
    .filter((i) => !off.has(String(i.number)))
    .map((i) => Number(i.balance) || 0)
    .filter((b) => b >= MIN_OWED)
    .reduce((s, b) => s + b, 0);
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

/**
 * The card may not contradict QuickBooks. "closed" on a job means finished and
 * paid, and the CRM files it under Done on that word alone, so it is refused
 * while money is missing. "collect_payment" is refused once it is all in; the
 * CRM already shows such a job as Done whatever its card says, and the card
 * claims only that it is paid, never that the work is finished.
 */
export function enforceMoney(parsed: Parsed, lead: { stage: string; raw?: Raw }): Parsed {
  const m = moneyOn(lead.raw);
  if (parsed.action === "collect_payment" && m.paidInFull) {
    return { ...parsed, action: "closed", next_step: `Paid in full in QuickBooks (${dollars(m.paid)}).`, evidence: null, suggest_stage: null };
  }
  // A lead that ended in a no is closed whatever was paid.
  if (parsed.action !== "closed" || parsed.suggest_stage === "lost" || lead.stage === "lost") return parsed;
  if (m.owed > 0) {
    return { ...parsed, action: "collect_payment", next_step: `${dollars(m.owed)} still owed in QuickBooks. Follow up on the invoice.`, evidence: null, suggest_stage: null };
  }
  if (m.partPaid) {
    const so = `${dollars(m.paid)} received of ${dollars(m.price)} plus tax.`;
    // The reader quoted the thread saying the work is done, or Chris set the stage:
    // a payment is missing. Otherwise the money is a deposit and the work is ahead.
    return (parsed.evidence && parsed.suggest_stage === "completed") || lead.stage === "completed"
      ? { ...parsed, action: "collect_payment", next_step: `${so} Check for a missing payment.`, suggest_stage: null }
      : { ...parsed, action: "schedule_job", next_step: `${so} Set the work date, or check for a missing payment.`, suggest_stage: null };
  }
  return parsed;
}
