/**
 * Netlify Background Function (`config.background: true` makes Netlify answer
 * 202 immediately and run the handler async, with automatic invocation
 * retries on a non-2xx): email Chris about a lead. Three callers:
 *
 *   - submit-lead, right after a Supabase insert (kind "new") or after folding a
 *     website resubmission into an existing lead (kind "merged").
 *   - portal-ops correspondence-append, when a text or voicemail arrives on a
 *     lead he already has (kind "update", with the new inbound entries).
 *
 * This is also where the job gets its short name for the subject line and a
 * voicemail caller gets their name (lib/lead-topic.ts). No reply is written:
 * Chris writes every one himself and the reply buttons open blank.
 *
 * Writes, in order: one only-if-absent merge of {topic, subject} before
 * the send (those are needed by every later email about the lead, and keeping
 * them stable is what threads the emails together), then raw.notified_at only
 * AFTER Resend accepted the email. A failed send leaves no stamp, so nothing
 * downstream ever treats an unsent email as sent.
 *
 * Internal-only: the caller must present the Supabase secret in
 * x-internal-auth. Both sites read the same env var and it never reaches the
 * browser, so a random visitor can't use this endpoint to send Chris
 * fabricated lead emails. Answers 200 after any send attempt (a retry would
 * double-send); answers 503 only when nothing was attempted because the lead
 * could not be read, which is exactly when a retry is safe and wanted.
 */

import { mergeRaw, patchLead, readLead, rawStr, type CorrespondenceEntry, inboundBodies } from "../lib/lead-db";
import { extractIdentity, findMatch, identityPatch, inboundText, loadCandidates, ownPhone, ownPhones, type Match } from "../lib/lead-identity";
import { checkScam, locateChecked, type Area, type ScamCheck } from "../lib/lead-triage";
import { emailChris, fallbackTopic, renderLeadEmail, type LeadPayload, type NotifyKind } from "../lib/lead-notify";
import { readTopic } from "../lib/lead-topic";

export const config = { background: true };

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

type Body = {
  payload?: LeadPayload;
  id?: string;
  merged?: boolean;
  update?: boolean;
  entries?: CorrespondenceEntry[];
};

export default async (request: Request): Promise<Response> => {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret || request.headers.get("x-internal-auth") !== secret) return reply({ error: "Unauthorized" }, 401);
  if (request.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  let body: Body;
  try {
    body = await request.json();
  } catch {
    return reply({ error: "Invalid JSON" }, 400);
  }

  const origin = new URL(request.url).origin;
  const now = new Date();
  const id = body.id;
  const entries = Array.isArray(body.entries) ? body.entries : [];
  // Entries mean an update even if a caller forgot the flag; a missing flag
  // must never turn a follow-up text into a "NEW LEAD" email.
  const kind: NotifyKind = body.update || entries.length ? "update" : body.merged ? "merged" : "new";
  if (kind !== "update" && !body.payload) return reply({ error: "Missing payload" }, 400);

  try {
    const lead = id ? await readLead(secret, id) : null;
    if (kind === "update") {
      if (!entries.length) return reply({ ok: true, skipped: "no entries" });
      // readLead returns null for "row missing" and for "Supabase unavailable"
      // alike. Nothing has been sent yet, so let Netlify retry rather than drop
      // the customer's message on a transient error.
      if (!lead) {
        console.error("notify-lead: lead unreadable for update", JSON.stringify({ id }));
        return reply({ error: "Lead unreadable" }, 503);
      }
    }

    // The payload for an update is the lead itself; submit-lead sends the
    // submission for new/merged.
    const payload: LeadPayload = body.payload ?? {
      name: lead?.name || undefined,
      email: lead?.email || undefined,
      phone: lead?.phone || undefined,
      address: lead?.address || undefined,
      message: lead?.message || undefined,
      channel: lead?.channel,
    };

    // Read once per lead, while it is unanswered; raw.draft_topic keeps the answer.
    const job =
      !rawStr(lead?.raw, "draft_topic") && (!lead || lead.stage === "new")
        ? await readTopic({
            project_type: payload.project_type || rawStr(lead?.raw, "project_type"),
            message: kind === "update" ? entries.map((e) => e.body).join("\n\n") : payload.message || (lead ? inboundBodies(lead) : undefined),
            gemini_notes: lead?.gemini_notes,
          })
        : null;
    if (job?.caller_name && lead && id && !(lead.name || "").trim()) {
      await patchLead(secret, id, { name: job.caller_name });
      lead.name = job.caller_name;
    }

    // One record per person (lib/lead-identity.ts). First fill blanks from the
    // sender's own words, then look for the same person already on file. A
    // "sure" match is merged into the OLDER lead right here; the email that
    // follows is then about the survivor. A "maybe" gets the Merge button.
    // Best effort throughout: a failure here must never cost the lead email.
    let duplicate: Match["other"] | null = null;
    if (lead && id && kind !== "merged") {
      const extracted = await extractIdentity(inboundText(lead)).catch(() => null);
      // A phone number the customer typed (an email signature, a form message)
      // is read by code, not the model: it is what links an email to their texts.
      const typedPhone = ownPhone(lead);
      const found = extracted || typedPhone ? { ...(extracted || {}), ...(typedPhone ? { phone: typedPhone } : {}) } : null;
      if (found) {
        const fill = identityPatch(lead, found);
        if (Object.keys(fill).length && (await patchLead(secret, id, fill))) {
          Object.assign(lead, fill);
          await mergeRaw(secret, id, { identity_filled: { ...fill, at: now.toISOString() } });
          console.log("notify-lead identity filled:", JSON.stringify({ id, fields: Object.keys(fill) }));
        }
        // A city with no street ("we're in Spokane") is not an address, but it
        // is enough for the service-area check below; kept in raw.city.
        if (found.city && !found.street && !(lead.address || "").trim() && !rawStr(lead.raw, "city")) {
          await mergeRaw(secret, id, { city: found.city });
          (lead.raw as Record<string, unknown>).city = found.city;
        }
      }
      const match = findMatch({ ...lead, raw: lead.raw as { junk?: unknown } }, await loadCandidates(secret, id), ownPhones(lead), extracted?.name);
      if (match?.verdict === "sure") {
        const survivor = await autoMerge(secret, id, match);
        if (survivor) {
          console.log("notify-lead auto-merged:", JSON.stringify({ from: id, into: survivor, reason: match.reason }));
          // Re-read the survivor and continue as an update to it, so Chris gets
          // one email about the lead he already has, not a second "new lead".
          const merged = await readLead(secret, survivor);
          if (merged) {
            return finishAsUpdate(secret, merged, origin, now, entries.length ? entries : inboundEntriesOf(lead));
          }
        }
      } else if (match?.verdict === "maybe" && kind === "new") {
        duplicate = match.other;
        console.log("notify-lead duplicate candidate:", JSON.stringify({ id, candidate: duplicate.id, reason: match.reason }));
      }
    }

    // One topic and one subject per lead: every email about it reuses them.
    // Service area and scam flags (lib/lead-triage.ts). Flags only: nothing is
    // deleted or sent. Run while the lead is unanswered; each result is stored
    // so a follow-up message does not re-run it.
    let area: Area | null = null;
    let scam: ScamCheck | null = null;
    if (lead && id && lead.stage === "new") {
      const raw = (lead.raw || {}) as Record<string, unknown>;
      const where = (lead.address || "").trim() || rawStr(raw, "city");
      const cachedArea = (raw.area as Area | undefined) || null;
      area = cachedArea;
      // A result cached for a city-only lookup is stale once a street arrives.
      if (area && typeof area.for === "string" && area.for !== where) area = null;
      // Did a geocoder actually answer? Only a confirmed miss counts against the address.
      let checked = Boolean(area);
      if (!area && where) {
        const loc = await locateChecked(where).catch(() => ({ area: null, checked: false }));
        area = loc.area ? { ...loc.area, for: where } : null;
        checked = loc.checked;
        if (area) await mergeRaw(secret, id, { area });
      }
      if (raw.scam_cleared !== true) {
        scam = (raw.scam_check as ScamCheck | undefined) || null;
        if (!scam || kind === "update") {
          const street = /\d+\s+\S+/.test(lead.address || "");
          // A street address that both geocoders answered for and neither could
          // place is itself a red flag; an outage or timeout is not.
          const mapped = street && checked ? Boolean(area) : null;
          scam = await checkScam(inboundText(lead), lead.phone, street, mapped, { email: lead.email, files: Array.isArray(lead.raw?.files) ? lead.raw.files.length : 0 }).catch(() => null);
          if (scam) await mergeRaw(secret, id, { scam_check: { ...scam, at: now.toISOString() } });
        }
      }
    }
    const triage = { area, scam };

    const topic = rawStr(lead?.raw, "draft_topic") || job?.topic || fallbackTopic(payload, lead);
    const rendered = renderLeadEmail(payload, id, { lead, triage, kind, entries, origin, topic, duplicate, now });
    if (id) {
      await mergeRaw(secret, id, { draft_topic: topic, notify_subject: rendered.baseSubject }, true);
    }

    const emailed = await emailChris(payload, id, { lead, triage, kind, entries, origin, topic, duplicate, now });
    if (emailed && id) await mergeRaw(secret, id, { notified_at: now.toISOString() });
    // A background function's response body is discarded, so the function log is
    // the only place to see whether the email went out.
    console.log("notify-lead result:", JSON.stringify({ id, kind, emailed }));
    return reply({ ok: true, emailed });
  } catch (err) {
    console.error("notify-lead threw:", err);
    return reply({ ok: false });
  }
};

const OPS = "https://portal-ops-dashboard.netlify.app/.netlify/functions";

/**
 * Fold `fromId` into the match (the older lead) through portal-ops' merge-leads,
 * which keeps the richer value on every field and unions photos and messages.
 * Returns the survivor's id, or null when the merge did not happen.
 */
async function autoMerge(secret: string, fromId: string, match: Match): Promise<string | null> {
  const passcode = process.env.OPS_PASSCODE;
  if (!passcode) return null;
  const into = match.other.id;
  try {
    const res = await fetch(`${OPS}/merge-leads`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${passcode}` },
      body: JSON.stringify({ from: fromId, into }),
    });
    if (!res.ok) {
      console.error("notify-lead auto-merge failed:", res.status, (await res.text()).slice(0, 200));
      return null;
    }
    await mergeRaw(secret, into, { auto_merged_from: fromId, auto_merged_reason: match.reason, auto_merged_at: new Date().toISOString() });
    return into;
  } catch (err) {
    console.error("notify-lead auto-merge threw:", err);
    return null;
  }
}

/** The inbound messages of a lead, for the "update" email after an auto-merge. */
function inboundEntriesOf(lead: { correspondence?: CorrespondenceEntry[] | null; message?: string | null; channel?: string | null; created_at?: string }): CorrespondenceEntry[] {
  const inbound = (lead.correspondence || []).filter((e) => e.direction === "in");
  if (inbound.length) return inbound.slice(-3);
  if ((lead.message || "").trim()) {
    return [{ id: "msg", type: lead.channel === "email" ? "email" : "text", direction: "in", at: lead.created_at || new Date().toISOString(), body: lead.message!.trim(), source: lead.channel || null } as CorrespondenceEntry];
  }
  return [];
}

/** After an auto-merge: email Chris about the survivor as an update, with the merged-in messages. */
async function finishAsUpdate(secret: string, lead: NonNullable<Awaited<ReturnType<typeof readLead>>>, origin: string, now: Date, entries: CorrespondenceEntry[]): Promise<Response> {
  const payload: LeadPayload = {
    name: lead.name || undefined,
    email: lead.email || undefined,
    phone: lead.phone || undefined,
    address: lead.address || undefined,
    message: lead.message || undefined,
    channel: lead.channel,
  };
  const topic = rawStr(lead.raw, "draft_topic") || fallbackTopic(payload, lead);
  const emailed = await emailChris(payload, lead.id, { lead, kind: "update", entries, origin, topic, now });
  if (emailed) await mergeRaw(secret, lead.id, { notified_at: now.toISOString() });
  console.log("notify-lead result:", JSON.stringify({ id: lead.id, kind: "update-after-merge", emailed }));
  return reply({ ok: true, merged_into: lead.id, emailed });
}
