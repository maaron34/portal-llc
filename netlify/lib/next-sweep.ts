/**
 * Which leads' next-step cards are older than what is on the lead.
 *
 * Every new message asks lead-next to rebuild the card, but that request is
 * fire-and-forget: if the model call fails or the request is lost, the card
 * keeps describing an older message until something else rebuilds it. Tony
 * Bissiri's card said "waiting on photos" for a day after he sent them
 * (daily CRM check, 2026-12-14). A payment asks for no rebuild at all, so a
 * card could tell Chris to collect money QuickBooks already had (12 of them on
 * 2026-12-26). The hourly next-sweep finds both kinds with this picker and asks
 * lead-next again.
 */
import type { CorrespondenceEntry } from "./lead-db";
import { moneyPrint } from "./lead-money";
import { realEntries, requestPrint } from "./lead-next";

export type SweepRow = {
  id: string;
  stage: string;
  message: string | null;
  correspondence: CorrespondenceEntry[] | null;
  raw: {
    junk?: unknown;
    next?: { based_on?: { id?: string | null; request?: string; money?: string } } | null;
    next_sweep?: { for?: string; tries?: number } | null;
    customer?: unknown;
    invoices?: unknown;
    [key: string]: unknown;
  } | null;
};

/** A message this new may still have its own rebuild in flight. */
export const GRACE_MS = 10 * 60 * 1000;
/** A lead whose rebuild keeps failing for the same message is left after this many tries. */
export const MAX_TRIES = 3;
/** Rebuilds queued per run, so a bad hour cannot turn into hundreds of model calls. */
export const MAX_PER_RUN = 10;
/** Only leads with a message this recent. 21 open leads last heard from before cards existed (summer 2026) have none, and rebuilding them helps nobody. */
export const WINDOW_MS = 30 * 86_400_000;

const CLOSED = new Set(["completed", "lost"]);

/** What the card should be based on now: the newest real message, the request text and QuickBooks. */
export function cardKey(row: SweepRow): string {
  const newest = realEntries(row.correspondence ?? []).at(-1);
  return `${newest?.id ?? ""}|${requestPrint(row.message)}|${moneyPrint(row.raw)}`;
}

/** The card was written before the newest message, or before the request text changed. */
function wordsMoved(row: SweepRow, now: number): boolean {
  if (CLOSED.has(row.stage)) return false;
  const newest = realEntries(row.correspondence ?? []).at(-1);
  // Leads with no messages get their card from submit-lead; nothing to compare against.
  if (!newest || now - new Date(newest.at).getTime() > WINDOW_MS) return false;
  const based = row.raw?.next?.based_on;
  return !(based && (based.id ?? null) === newest.id && based.request === requestPrint(row.message));
}

/**
 * The card was written before a payment, an invoice or a balance changed. No
 * age limit, since a balance can be paid months after the last message, and
 * completed jobs count, since the lead page still shows their card. A lead with
 * no card is left alone: a payment is not a reason to invent a next step.
 */
function moneyMoved(row: SweepRow): boolean {
  if (row.stage === "lost" || !row.raw?.next) return false;
  return (row.raw.next.based_on?.money ?? "") !== moneyPrint(row.raw);
}

/** Leads whose card is out of date, unread messages first, at most MAX_PER_RUN. */
export function staleLeads(rows: SweepRow[], now: number): { id: string; key: string; tries: number }[] {
  const words: { id: string; key: string; tries: number }[] = [];
  const money: { id: string; key: string; tries: number }[] = [];
  for (const row of rows) {
    if (row.raw?.junk) continue;
    // A message this new has its own rebuild coming, which reads QuickBooks too.
    const newest = realEntries(row.correspondence ?? []).at(-1);
    if (newest && now - new Date(newest.at).getTime() < GRACE_MS) continue;
    const said = wordsMoved(row, now);
    if (!said && !moneyMoved(row)) continue;
    const key = cardKey(row);
    const prior = row.raw?.next_sweep;
    const tries = prior?.for === key ? prior.tries ?? 0 : 0;
    if (tries >= MAX_TRIES) continue;
    (said ? words : money).push({ id: row.id, key, tries });
  }
  return [...words, ...money].slice(0, MAX_PER_RUN);
}
