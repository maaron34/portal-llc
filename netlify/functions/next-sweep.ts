/**
 * Scheduled, hourly: rebuild any next-step card that is older than its lead's
 * newest message or its latest QuickBooks payment (lib/next-sweep.ts says which). It only queues lead-next, a
 * background function, so the run itself takes seconds. Netlify runs
 * scheduled functions on the production deploy only.
 */
import { SUPABASE_URL, auth, mergeRaw } from "../lib/lead-db";
import { staleLeads, type SweepRow } from "../lib/next-sweep";

export const config = { schedule: "@hourly" };

const PAGE = 200;
const NEXT_URL = "https://buildwithportal.com/.netlify/functions/lead-next";

export default async (): Promise<Response> => {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) return new Response("Server config missing", { status: 500 });

  // Every lead not lost, a page at a time, so an old lead with a new message or a
  // late payment is never missed. Jobs known only from QuickBooks have no messages.
  const rows: SweepRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/leads?stage=neq.lost` +
        `&select=id,stage,message,correspondence,raw&order=id&limit=${PAGE}&offset=${offset}`,
      { headers: auth(secret) }
    );
    if (!res.ok) {
      console.error("next-sweep read failed:", res.status);
      return new Response("read failed", { status: 502 });
    }
    const page = (await res.json()) as SweepRow[];
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  const picked = staleLeads(rows, Date.now());

  let queued = 0;
  for (const lead of picked) {
    // Count the try first: if the count cannot be saved, skip the lead rather
    // than risk asking for a rebuild every hour with no limit.
    const counted = await mergeRaw(secret, lead.id, { next_sweep: { for: lead.key, tries: lead.tries + 1, at: new Date().toISOString() } });
    if (!counted) {
      console.error("next-sweep could not record the try; skipped:", lead.id);
      continue;
    }
    try {
      const r = await fetch(NEXT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-internal-auth": secret },
        body: JSON.stringify({ lead_id: lead.id }),
      });
      if (r.ok) queued++;
      else console.error("next-sweep lead-next rejected:", lead.id, r.status);
    } catch (err) {
      console.error("next-sweep lead-next failed:", lead.id, err);
    }
  }
  console.log("next-sweep:", JSON.stringify({ stale: picked.length, queued, ids: picked.map((p) => p.id) }));
  return new Response(JSON.stringify({ stale: picked.length, queued }), { status: 200 });
};
