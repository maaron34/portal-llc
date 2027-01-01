/**
 * POST /.netlify/functions/lead-next-check - the card lead-next WOULD write for
 * one lead (and the model's own answers), without saving it. Passcode-gated (Bearer OPS_PASSCODE). Body:
 * { lead_id, as_of? }; as_of (ISO time) replays the messages as they stood
 * then; the stage, price, and QuickBooks figures are always today's. Exists because the OpenRouter key lives only in Netlify, so the card
 * reader cannot be run from a laptop.
 */

import { authorized, json } from "../lib/http";
import { readLead } from "../lib/lead-db";
import { FAILED, readNext } from "../lib/lead-next";

export default async (request: Request): Promise<Response> => {
  if (!authorized(request)) return json({ error: "Unauthorized" }, 401);
  if (request.method !== "POST") return json({ error: "POST only" }, 405);
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) return json({ error: "Server config missing" }, 500);
  const body = ((await request.json().catch(() => null)) ?? {}) as { lead_id?: string; as_of?: string };
  const lead = body.lead_id ? await readLead(secret, body.lead_id) : null;
  if (!lead) return json({ error: "Lead not found" }, 404);
  const now = body.as_of ? new Date(body.as_of) : new Date();
  if (!Number.isFinite(now.getTime())) return json({ error: "as_of must be an ISO time" }, 400);
  const correspondence = (lead.correspondence ?? []).filter((e) => !(new Date(e.at).getTime() > now.getTime()));
  let said = "";
  const next = await readNext({ ...lead, correspondence }, { now, onRaw: (answer) => (said += (said ? "\n--- asked again ---\n" : "") + answer) });
  return next === FAILED ? json({ error: "model call failed", said }, 502) : json({ next, said }, 200);
};
