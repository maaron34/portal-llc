/**
 * Netlify Function: capture a website lead to the Supabase `leads` table — the
 * canonical system-of-record — then hand off to notify-lead, which drafts a
 * suggested reply and emails Chris (see lib/lead-notify.ts for what that email
 * is). A failed email never blocks capture.
 *
 * Wiring: Contact.tsx and LandingPage.tsx AWAIT this call and gate
 * their success UI on the response — if capture fails, the lead went nowhere
 * (there is no other relay anymore), so the form must show its error state
 * instead of a false thank-you. The email is queued to a background function
 * so the visitor only waits for classify + insert (~2s). If queueing fails, we
 * fall back to sending the email inline — slower for that one visitor, but
 * Chris never silently misses a lead.
 *
 * Server-side because the Supabase SECRET key (process.env.SUPABASE_SECRET_KEY)
 * must never reach the browser bundle — it bypasses row-level security and can
 * read/write every row. The public project URL is safe to hardcode.
 */

import { emailChris, type LeadPayload } from "../lib/lead-notify";
import { digits10, uploadToken } from "../lib/lead-links";
import { isGeneratorTest } from "../../src/lib/driveway-shared";
import { attributionFill, serverLeadSource } from "../lib/lead-attribution";
import { mergeRaw } from "../lib/lead-db";
import { leadByExtraContact } from "../lib/lead-identity";
import { isPortalEmail } from "../lib/portal-self";

const SUPABASE_URL = "https://tldsueyauxlctrywnfed.supabase.co";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });

/**
 * Screen a website-form submission: real customer lead, or a vendor pitch
 * (SEO/marketing/VA spam)? Reuses the classify-sms function. Fail-open: any error
 * or uncertainty returns false (treated as a lead) so a real one is never dropped.
 *
 * `channel: "website"` matters: the classifier's default prompt is tuned for
 * cold SMS to the business line, where a contentless text really is spam. A form
 * on our own site is the opposite — the submitter typed a name, email and phone
 * to reach us, so a thin message ("Google", an address paste) is a customer who
 * didn't feel like writing, not a spammer. Judging those two the same way junked
 * four real Google Ads leads in July/August 2026.
 */
async function isVendorSpam(origin: string, text: string, from?: string): Promise<boolean> {
  try {
    // Same deploy, not the hardcoded production host. Pointing at production
    // meant a deploy preview screened its submissions with whatever prompt was
    // already live, so a change to the classifier could not be tested before
    // merging it — and every form submission took a round-trip out to the
    // public internet and back to reach a function sitting beside this one.
    const r = await fetch(`${origin}/.netlify/functions/classify-sms`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, from, channel: "website" }),
    });
    if (!r.ok) return false;
    const v = (await r.json()) as { lead?: boolean; confidence?: number };
    return v.lead === false && (v.confidence ?? 0) >= 0.7;
  } catch {
    return false;
  }
}

type ExistingLead = {
  id: string;
  created_at?: string;
  name: string | null;
  email: string | null;
  address: string | null;
  message: string | null;
  phone: string | null;
  raw: { junk?: unknown; quiet?: unknown; [key: string]: unknown } | null;
  // Attribution, read so a merged submission can fill it when blank.
  lead_source?: string | null;
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_term?: string | null;
  utm_content?: string | null;
  gclid?: string | null;
  gbraid?: string | null;
  wbraid?: string | null;
  oppref?: string | null;
  fbclid?: string | null;
  http_referrer?: string | null;
  landing_page?: string | null;
};

const EXISTING_SELECT =
  "id,created_at,name,email,address,message,phone,raw," +
  "lead_source,utm_source,utm_medium,utm_campaign,utm_term,utm_content,gclid,gbraid,wbraid,oppref,fbclid,http_referrer,landing_page";

/**
 * Find a lead already on file for this phone number, matching on the last 10
 * digits rather than the stored string.
 *
 * Why this exists: website leads are keyed by email and texted leads by phone,
 * so the same person reaching us both ways used to land as two records — the
 * form submission with their name and project, and a second, nameless one
 * holding the photos they texted. Chris then had a lead with no name and no
 * context sitting next to a lead with no photos, and no way to tell they were
 * the same job. QUO is our missed-call text-back service, so the same-person-
 * two-ways case is the normal path, not an edge case.
 *
 * Junk-flagged leads are skipped so a real inquiry never gets merged into a
 * dismissed one. Best effort: any failure returns null and we create a new lead
 * as before, which is the old behavior rather than a lost lead.
 */
/**
 * The same message, word for word, from a different person is a bot. Form bots
 * rotate the name, phone and address (fake ones that pass every required-field
 * check) and keep the pitch; two "we are currently evaluating your products /
 * services ... scope of work available for your review here" submissions arrived
 * on 2026-10-09 under different names and were both emailed to Chris as leads.
 * Short messages ("need a quote") are excluded: real people write those alike.
 */
function normalizeMessage(s: string | null | undefined): string {
  return (s || "").toLowerCase().replace(/\s+/g, " ").trim();
}

async function sameMessageFromSomeoneElse(secret: string, message: string, phone: string, email: string): Promise<boolean> {
  const key = normalizeMessage(message);
  if (key.length < 80) return false;
  const since = new Date(Date.now() - 365 * 86_400_000).toISOString();
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/leads?select=phone,email,message&channel=eq.website&created_at=gte.${since}&order=created_at.desc&limit=600`,
      { headers: { apikey: secret, Authorization: `Bearer ${secret}` } }
    );
    if (!res.ok) return false;
    const rows = (await res.json()) as { phone: string | null; email: string | null; message: string | null }[];
    const mine = digits10(phone);
    const myEmail = email.toLowerCase();
    return rows.some(
      (r) =>
        normalizeMessage(r.message) === key &&
        !(mine && digits10(r.phone || "") === mine) &&
        !(myEmail && (r.email || "").toLowerCase() === myEmail)
    );
  } catch {
    return false;
  }
}

async function findLeadByPhone(secret: string, phone: string): Promise<ExistingLead | null> {
  const key = digits10(phone);
  if (!key) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/leads?phone=not.is.null&select=${EXISTING_SELECT}` +
        `&order=created_at.desc&limit=500`,
      { headers: { apikey: secret, Authorization: `Bearer ${secret}` } }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as ExistingLead[];
    const matches = rows.filter((r) => digits10(r.phone || "") === key && !r.raw?.junk);
    // Prefer a record that already has a name over a bare one, then the most
    // recent (the query is ordered newest first). Where a form submission and a
    // texted-photo record both exist for one person, the named record is the
    // one carrying the project description, so it is the one to keep building
    // on — otherwise every later text would pile onto the anonymous record and
    // Chris would still be looking at a lead with no name.
    return matches.find((r) => (r.name || "").trim()) ?? matches[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * The lead that lists this phone or email as another contact (a spouse, a business
 * partner). Checked only after the lead's own phone, and never when the email is
 * some lead's own: that lead comes first. Best effort, like the phone match.
 */
async function findLeadByExtraContact(secret: string, phone: string, email: string): Promise<ExistingLead | null> {
  if (!phone && !email) return null;
  const headers = { apikey: secret, Authorization: `Bearer ${secret}` };
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/leads?raw->merged_contacts=not.is.null&select=${EXISTING_SELECT}&order=created_at.desc&limit=500`, { headers });
    if (!res.ok) return null;
    const hit = leadByExtraContact((await res.json()) as ExistingLead[], phone, email);
    if (!hit || !email || (hit.email || "").trim().toLowerCase() === email.toLowerCase()) return hit;
    // Their own lead has the email in either column: one that began with a phone keeps the phone as its dedupe_key.
    const mine = email.toLowerCase();
    const or = encodeURIComponent(`(dedupe_key.eq."${mine}",email.ilike."${mine}")`);
    const own = await fetch(`${SUPABASE_URL}/rest/v1/leads?or=${or}&select=id,email,dedupe_key&limit=20`, { headers });
    // Unsure whose it is: leave it a lead of its own, which can still be merged.
    if (!own.ok) return null;
    const rows = (await own.json()) as { id: string; email: string | null; dedupe_key: string | null }[];
    return rows.some((r) => r.id !== hit.id && ((r.email || "").trim().toLowerCase() === mine || r.dedupe_key === mine)) ? null : hit;
  } catch {
    return null;
  }
}

/**
 * Fold a new submission into the lead already on file for that phone.
 *
 * Only fills blanks — an existing name, email or address is never overwritten,
 * because the earlier record is usually the richer one (a form submission) and
 * the new arrival is usually a bare text. A genuinely new message is appended
 * with its date and channel instead of replacing what's there, so the lead page
 * reads as the history of the conversation: what they submitted, then what they
 * texted. Best effort — a failed patch still returns the matched id, so the
 * caller attaches photos and correspondence to the right lead either way.
 */
/**
 * Write a merged submission's attribution in one conditional UPDATE: it only
 * applies while the row still has no click ID, UTM source or outside referrer,
 * so two submissions racing for the same lead cannot both write (first wins).
 * True when the row was updated.
 */
async function fillAttribution(secret: string, id: string, columns: Record<string, string>): Promise<boolean> {
  if (!Object.keys(columns).length) return false;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/leads?id=eq.${encodeURIComponent(id)}` +
        `&gclid=is.null&gbraid=is.null&wbraid=is.null&oppref=is.null&fbclid=is.null&utm_source=is.null&or=(http_referrer.is.null,http_referrer.eq.direct)`,
      {
        method: "PATCH",
        headers: {
          apikey: secret,
          Authorization: `Bearer ${secret}`,
          "Content-Type": "application/json",
          Prefer: "return=representation",
        },
        body: JSON.stringify(columns),
      }
    );
    if (!res.ok) return false;
    const rows = (await res.json()) as unknown[];
    return rows.length > 0;
  } catch {
    return false;
  }
}

async function mergeIntoLead(secret: string, existing: ExistingLead, payload: LeadPayload): Promise<void> {
  const patch: Record<string, string> = {};
  const fill = (field: "name" | "email" | "address", value: string) => {
    if (value && !(existing[field] || "").trim()) patch[field] = value;
  };
  fill("name", (payload.name || "").trim());
  fill("email", (payload.email || "").trim());
  fill("address", (payload.address || "").trim());

  const incoming = (payload.message || "").trim();
  const current = (existing.message || "").trim();
  if (incoming && !current) {
    patch.message = incoming;
  } else if (incoming && !current.includes(incoming)) {
    const when = new Date().toISOString().slice(0, 10);
    const via = payload.channel && payload.channel !== "website" ? `via ${payload.channel}` : "via the website";
    patch.message = `${current}\n\n--- ${when}, ${via} ---\n${incoming}`;
  }

  // The ad click or source this submission arrived with, when the lead on file
  // has none (a text-first lead, or an earlier direct visit). Never overwrites.
  const attribution = attributionFill(existing, payload);
  if (attribution && (await fillAttribution(secret, existing.id, attribution.columns))) {
    await mergeRaw(secret, existing.id, attribution.raw, true);
  }

  if (!Object.keys(patch).length) return;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/leads?id=eq.${encodeURIComponent(existing.id)}`, {
      method: "PATCH",
      headers: {
        apikey: secret,
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(patch),
    });
  } catch {
    /* best effort — the id we return is what matters */
  }
}

/**
 * Hand the notification email (Resend) to the background function on this
 * same deploy. Netlify answers 202 before the handler runs,
 * so this await costs one local round-trip, not the whole notification.
 * Returns false on any failure so the caller can fall back to inline.
 */
async function queueNotify(origin: string, payload: LeadPayload, id?: string, merged = false): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${origin}/.netlify/functions/notify-lead`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-auth": process.env.SUPABASE_SECRET_KEY || "",
      },
      body: JSON.stringify({ payload, id, merged }),
      signal: controller.signal,
    });
    if (!res.ok) console.error("notify-lead queue rejected:", res.status);
    return res.ok;
  } catch (err) {
    console.error("notify-lead queue failed:", err);
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

/** Queue the CRM's next-step read for this lead (lead-next.ts). Never fails the submit. */
async function queueNext(origin: string, id: string): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${origin}/.netlify/functions/lead-next`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-auth": process.env.SUPABASE_SECRET_KEY || "" },
      body: JSON.stringify({ lead_id: id }),
      signal: controller.signal,
    });
    if (!res.ok) console.error("lead-next queue rejected:", res.status);
  } catch (err) {
    console.error("lead-next queue failed:", err);
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * A real lead (new or merged into one on file) gets an upload token, so the
 * thank-you screen can attach photos or plans to it (lead-upload.ts). Junk and
 * a junk duplicate get none: nothing should be able to add files to them.
 */
export default async (request: Request): Promise<Response> => {
  const res = await capture(request);
  if (res.status !== 200) return res;
  const body = (await res.json()) as { ok?: boolean; id?: string; junk?: boolean; duplicate?: boolean; merged?: boolean };
  const real = body.ok && body.id && !body.junk && (!body.duplicate || body.merged);
  return json(real ? { ...body, upload_token: uploadToken(body.id as string) } : body, 200);
};

async function capture(request: Request): Promise<Response> {
  // CORS preflight (browsers send this before cross-origin POSTs).
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) {
    console.error("SUPABASE_SECRET_KEY env var is missing");
    return json({ error: "Server config missing" }, 500);
  }

  // Cap payload size (a lead form is well under 50 KB) so the open endpoint
  // can't be used to exhaust function memory with a giant body.
  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > 50_000) {
    return json({ error: "Payload too large" }, 413);
  }

  let payload: LeadPayload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  // One classifier for the CRM label, so a visitor on an old copy of the site
  // still gets "Google Ads" / "ChatGPT Ads" / "ChatGPT organic" right.
  payload.lead_source = serverLeadSource(payload as Record<string, unknown>);

  const email = (payload.email || "").trim();
  const name = (payload.name || "").trim();
  const phone = (payload.phone || "").trim();
  // Require at least a name, email, or phone so direct hits from bots don't
  // store empty rows. QUO/SMS leads often arrive with only a phone number.
  if (!email && !name && !phone) {
    return json({ error: "Lead needs a name, email, or phone" }, 400);
  }

  // Mail from one of Chris's own addresses is never a new lead. On 2026-12-17
  // Chris answered a customer from his personal Gmail, the email reader did not
  // know that address as his, and the CRM made a lead in Chris's name carrying
  // the customer's quoted phone. The reader files Chris's mail
  // as outgoing on the customer's lead; this is the backstop if it ever does not.
  // Website forms are left alone, so Chris testing a form still sees it work.
  if (payload.channel === "email" && isPortalEmail(email)) {
    console.warn("submit-lead: refused a lead from Portal's own address", email);
    return json({ ok: true, skipped: "portal_self" }, 200);
  }

  // The current website forms (form_version "2", Chris 2026-10-04) require a
  // name, a US phone, a street address and a city. Older bundles still open in
  // someone's browser send none of those markers and are accepted as before,
  // so a visitor on a stale page never loses their request to this check.
  if (String((payload as { form_version?: unknown }).form_version || "") === "2") {
    const p = payload as { street?: unknown; city?: unknown };
    const d = phone.replace(/\D/g, "");
    const usPhone = d.length === 10 || (d.length === 11 && d.startsWith("1"));
    const missing = [
      !name && "your name",
      !usPhone && "a 10-digit phone number",
      !String(p.street || "").trim() && "your street address",
      // A street with no number is not an address Chris can visit, and every
      // bot that filled the field with letters ("Jcfkpi") stops here.
      String(p.street || "").trim() && !/\d/.test(String(p.street)) && "your street number",
      !String(p.city || "").trim() && "your city",
    ].filter((m): m is string => Boolean(m));
    const list = missing.length > 1 ? `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}` : missing[0];
    if (missing.length) return json({ error: `Please add ${list}.` }, 400);
  }

  // The Concrete Generator on a preview address: keep the row so the test can
  // run end to end, but as junk, with no email, no merge and no next-step read.
  if (isGeneratorTest(payload.source, new URL(request.url).hostname)) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/leads`, {
      method: "POST",
      headers: { apikey: secret, Authorization: `Bearer ${secret}`, "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({
        name: `TEST ${name}`.trim(),
        phone,
        message: payload.message || null,
        channel: "website",
        raw: { ...payload, junk: true, junk_reason: "generator test" },
      }),
    });
    if (!res.ok) return json({ error: "Supabase insert failed", status: res.status }, 502);
    const rows = (await res.json()) as { id: string }[];
    return json({ ok: true, id: rows[0]?.id, test: true }, 200);
  }

  // Website-form submissions aren't pre-screened, so filter out vendor pitches
  // (SEO/marketing/VA spam) before they clutter the inbox or email Chris. Cron
  // sources (quo/email/voicemail) are already classified upstream.
  const isWebsite = !payload.channel || payload.channel === "website";
  // A record written from an older signal (a PandaDoc signature, a QuickBooks
  // payment): stored, merged, never emailed as news.
  const quiet = (payload as { quiet?: unknown }).quiet === true;
  // A click we paid for is never auto-junked. Vendors pitching us arrive direct
  // or via a scraped list; they don't come through a Google/Meta ad we're billed
  // for. Suppressing one of these costs us the click AND the job, so the bar for
  // a paid lead is a human deciding, not a classifier. (Four real Google Ads
  // leads were silently junked before this rule: two were address-only pastes,
  // two were one-word messages.)
  const paidClick = Boolean(payload.gclid || payload.gbraid || payload.wbraid || payload.oppref || payload.fbclid || payload.utm_source);
  const screenText = [payload.project_type, payload.timeline, payload.message, name].filter(Boolean).join("\n");
  const origin = new URL(request.url).origin;
  const vendor = isWebsite && screenText && !paidClick ? await isVendorSpam(origin, screenText, email || phone) : false;
  const botCopy = isWebsite && !vendor && !paidClick ? await sameMessageFromSomeoneElse(secret, payload.message || "", phone, email) : false;
  const junk = vendor || botCopy;

  // Same person, second channel? Fold it into the lead already on file instead
  // of opening a nameless second one. Junk submissions skip this: they should
  // never touch a real lead's record.
  const existing = junk ? null : ((phone ? await findLeadByPhone(secret, phone) : null) ?? (await findLeadByExtraContact(secret, phone, email)));
  if (existing) {
    await mergeIntoLead(secret, existing, payload);
    // The merge rewrites the request text, not the timeline, so ask for a fresh next step here.
    await queueNext(origin, existing.id);
    // A form submission still emails Chris even though no new lead was created:
    // someone filling in the form is asking for a reply, and the whole point of
    // merging is that he sees it against the context he already has. A merged
    // text or voicemail is NOT emailed from here: the cron that captured it
    // appends it to the lead's timeline next, and correspondence-append emails
    // Chris about the genuinely new messages (one email, never two).
    if (isWebsite && !quiet) {
      if (!(await queueNotify(origin, payload, existing.id, true))) await emailChris(payload, existing.id, { kind: "merged", origin });
    }
    return json({ ok: true, id: existing.id, merged: true }, 200);
  }

  // Map only known columns; stash the full payload in `raw` for anything we
  // didn't model yet. stage, created_at, and channel-default use table defaults.
  const row = {
    name: name || null,
    email: email || null,
    phone: phone || null,
    address: (payload.address || "").trim() || null,
    message: (payload.message || "").trim() || null,
    lead_source: payload.lead_source || null,
    utm_source: payload.utm_source || null,
    utm_medium: payload.utm_medium || null,
    utm_campaign: payload.utm_campaign || null,
    utm_term: payload.utm_term || null,
    utm_content: payload.utm_content || null,
    gclid: payload.gclid || null,
    gbraid: payload.gbraid || null,
    wbraid: payload.wbraid || null,
    oppref: payload.oppref || null,
    fbclid: payload.fbclid || null,
    http_referrer: payload.http_referrer || null,
    landing_page: payload.landing_page || null,
    channel: payload.channel || "website",
    dedupe_key: email ? email.toLowerCase() : phone || null,
    raw: junk ? { ...payload, junk: true, junk_reason: botCopy ? "same message as another lead" : "vendor pitch" } : payload,
  };

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/leads`, {
      method: "POST",
      headers: {
        apikey: secret,
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify(row),
    });

    // Duplicate dedupe_key (same email already a lead, e.g. a returning customer
    // who filled in the form again without a phone, or a concurrent cron create):
    // fold the submission into the existing lead exactly like the phone match
    // above, and email Chris about it when it came from the website. This branch
    // used to return ok and drop the message on the floor, so a returning
    // customer saw a thank-you page and Chris heard nothing.
    if (res.status === 409 && row.dedupe_key) {
      const ex = await fetch(
        `${SUPABASE_URL}/rest/v1/leads?dedupe_key=eq.${encodeURIComponent(row.dedupe_key)}` +
          `&select=${EXISTING_SELECT}&limit=1`,
        { headers: { apikey: secret, Authorization: `Bearer ${secret}` } }
      );
      if (ex.ok) {
        const rows = (await ex.json()) as ExistingLead[];
        const found = rows[0];
        if (found?.id) {
          if (junk || found.raw?.junk) return json({ ok: true, id: found.id, duplicate: true }, 200);
          await mergeIntoLead(secret, found, payload);
          await queueNext(origin, found.id);
          // A lead created seconds ago lost a race with another capture path
          // (a cron insert and this form in the same moment); its "new lead"
          // email is already on its way and carries the same person.
          // A quiet record never queued one, so a real inquiry right behind it still emails.
          const justCreated = found.raw?.quiet !== true && found.created_at ? Date.now() - new Date(found.created_at).getTime() < 2 * 60 * 1000 : false;
          if (isWebsite && !justCreated && !quiet) {
            if (!(await queueNotify(origin, payload, found.id, true))) await emailChris(payload, found.id, { kind: "merged", origin });
          }
          return json({ ok: true, id: found.id, merged: true, duplicate: true }, 200);
        }
      }
      return json({ ok: true, duplicate: true }, 200);
    }

    if (!res.ok) {
      const errorText = await res.text();
      console.error("Supabase insert error:", res.status, errorText);
      return json({ error: "Supabase insert failed", status: res.status }, 502);
    }

    const data = await res.json();
    const id = Array.isArray(data) ? data[0]?.id : data?.id;

    // Vendor spam is recorded (raw.junk) but stays out of the inbox — no email
    // to Chris.
    if (junk) return json({ ok: true, id, junk: true }, 200);

    // The CRM's next-step line for the new lead (lead-next.ts). Best effort.
    if (id) await queueNext(origin, id);

    // A record written from an older signal (a PandaDoc signature or a
    // QuickBooks payment the CRM never saw as a lead) is not news to Chris: no
    // "NEW LEAD" email. Five of those went out on 2026-10-11 before this flag.
    if (quiet) return json({ ok: true, id, notify: "skipped" }, 200);

    // Queue the email to the background function so the visitor gets their
    // success state now. Inline fallback if queueing fails (e.g. the plan tier
    // rejects background functions): slower, but Chris still gets the email.
    if (await queueNotify(origin, payload, id)) {
      return json({ ok: true, id, notify: "queued" }, 200);
    }
    const emailed = await emailChris(payload, id, { origin });

    return json({ ok: true, id, emailed }, 200);
  } catch (err) {
    console.error("Supabase fetch threw:", err);
    return json({ error: "Network error reaching Supabase" }, 502);
  }
}
