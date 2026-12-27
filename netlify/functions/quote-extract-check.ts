/**
 * POST /.netlify/functions/quote-extract-check { lead_id } - the price
 * quote-extract WOULD save for one lead (and the model's own answers), without
 * saving it. Passcode-gated (Bearer OPS_PASSCODE), like lead-next-check, because
 * the OpenRouter key lives only in Netlify.
 */

import { authorized, json } from "../lib/http";
import { readLead } from "../lib/lead-db";
import { FAILED, latestQuote } from "../lib/quote-extract";

export default async (request: Request): Promise<Response> => {
  if (!authorized(request)) return json({ error: "Unauthorized" }, 401);
  if (request.method !== "POST") return json({ error: "POST only" }, 405);
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) return json({ error: "Server config missing" }, 500);
  const body = ((await request.json().catch(() => null)) ?? {}) as { lead_id?: string };
  const lead = body.lead_id ? await readLead(secret, body.lead_id) : null;
  if (!lead) return json({ error: "Lead not found" }, 404);
  const said: string[] = [];
  const quote = await latestQuote(lead.correspondence ?? [], { onRaw: (answer) => said.push(answer) });
  return quote === FAILED ? json({ error: "model call failed", said }, 502) : json({ quote, said }, 200);
};
