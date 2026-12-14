/**
 * Which leads' next-step cards are older than what is on the lead.
 *
 * Every new message asks lead-next to rebuild the card, but that request is
 * fire-and-forget: if the model call fails or the request is lost, the card
 * keeps describing an older message until something else rebuilds it. Tony
 * Bissiri's card said "waiting on photos" for a day after he sent them
 * (daily CRM check, 2026-12-14). The hourly next-sweep finds those leads with
 * this picker and asks lead-next again.
 */
import type { CorrespondenceEntry } from "./lead-db";
import { realEntries, requestPrint } from "./lead-next";

export type SweepRow = {
  id: string;
  stage: string;
  message: string | null;
  correspondence: CorrespondenceEntry[] | null;
  raw: {
    junk?: unknown;
    next?: { based_on?: { id?: string | null; request?: string } } | null;
    next_sweep?: { for?: string; tries?: number } | null;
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

/** What the card should be based on now: the newest real message and the request text. */
export function cardKey(row: SweepRow): string {
  const newest = realEntries(row.correspondence ?? []).at(-1);
  return `${newest?.id ?? ""}|${requestPrint(row.message)}`;
}

/** Leads whose card is out of date, in the order given, at most MAX_PER_RUN. */
export function staleLeads(rows: SweepRow[], now: number): { id: string; key: string; tries: number }[] {
  const out: { id: string; key: string; tries: number }[] = [];
  for (const row of rows) {
    if (CLOSED.has(row.stage) || row.raw?.junk) continue;
    const entries = realEntries(row.correspondence ?? []);
    const newest = entries.at(-1);
    // Leads with no messages get their card from submit-lead; nothing to compare against.
    if (!newest) continue;
    const age = now - new Date(newest.at).getTime();
    if (age < GRACE_MS || age > WINDOW_MS) continue;
    const based = row.raw?.next?.based_on;
    if (based && (based.id ?? null) === newest.id && based.request === requestPrint(row.message)) continue;
    const key = cardKey(row);
    const prior = row.raw?.next_sweep;
    const tries = prior?.for === key ? prior.tries ?? 0 : 0;
    if (tries >= MAX_TRIES) continue;
    out.push({ id: row.id, key, tries });
    if (out.length >= MAX_PER_RUN) break;
  }
  return out;
}
