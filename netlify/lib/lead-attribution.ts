/**
 * Attribution on the server: the CRM label for a website lead, and what a
 * merged submission may add to the lead already on file.
 */
import { classifyLeadSource, hasSource, type AttributionFields } from "../../src/lib/lead-source";

/** Columns on `leads` that hold attribution. gbraid, wbraid and oppref have none yet: they live in `raw`. */
export const ATTRIBUTION_COLUMNS = [
  "lead_source",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gclid",
  "fbclid",
  "http_referrer",
  "landing_page",
] as const;
export const RAW_ONLY_KEYS = ["gbraid", "wbraid", "oppref"] as const;

type Fields = Partial<Record<string, unknown>>;

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function asFields(row: Fields, raw?: Fields | null): AttributionFields {
  const pick = (k: string) => str(row[k]) || str(raw?.[k]);
  return {
    utm_source: pick("utm_source"),
    utm_medium: pick("utm_medium"),
    utm_campaign: pick("utm_campaign"),
    utm_term: pick("utm_term"),
    utm_content: pick("utm_content"),
    gclid: pick("gclid"),
    gbraid: pick("gbraid"),
    wbraid: pick("wbraid"),
    fbclid: pick("fbclid"),
    oppref: pick("oppref"),
    referrer: pick("http_referrer"),
  };
}

/**
 * lead_source values that name a channel or a record type, not where the
 * person came from. A lead labelled with one of these has no source yet.
 */
const UNTRACKED_LABELS = new Set(["", "direct / organic", "quo", "quo-sms", "voicemail", "forwarded email", "email", "website"]);
export function isUntrackedLabel(label: unknown): boolean {
  const l = str(label).toLowerCase();
  return UNTRACKED_LABELS.has(l) || l.endsWith("(not captured as a lead)");
}

/** True when the payload carries the website's attribution fields at all. */
export function isWebsiteAttribution(payload: Fields): boolean {
  return "http_referrer" in payload || "landing_page" in payload;
}

/**
 * The lead_source the server saves for a website submission. Re-classified
 * here so a visitor on an old copy of the site still gets the current label.
 * Payloads without the website's attribution fields (texts, emails, PandaDoc,
 * QuickBooks) keep the label their writer chose.
 */
export function serverLeadSource(payload: Fields): string | undefined {
  if (!isWebsiteAttribution(payload)) return str(payload.lead_source) || undefined;
  return classifyLeadSource(asFields(payload));
}

/**
 * What a merged submission adds to an existing lead's attribution.
 * Only when the existing lead has no source at all (no click ID, no UTM, no
 * outside referrer) and the new submission has one. Existing attribution is
 * never overwritten, and only blank columns are filled.
 */
export function attributionFill(
  existing: Fields & { raw?: Fields | null },
  payload: Fields
): { columns: Record<string, string>; raw: Record<string, string> } | null {
  if (hasSource(asFields(existing, existing.raw)) || !isUntrackedLabel(existing.lead_source)) return null;
  const incoming = asFields(payload);
  if (!hasSource(incoming)) return null;
  const columns: Record<string, string> = {};
  for (const col of ATTRIBUTION_COLUMNS) {
    const value = col === "lead_source" ? classifyLeadSource(incoming) : str(payload[col]);
    const current = str(existing[col]);
    // lead_source on an untracked lead is a channel word ("quo", "Direct / Organic"): replace it.
    if (value && (col === "lead_source" || !current)) columns[col] = value;
  }
  const raw: Record<string, string> = {};
  for (const k of RAW_ONLY_KEYS) if (str(payload[k])) raw[k] = str(payload[k]);
  raw.attribution_from = `merged website submission ${new Date().toISOString().slice(0, 10)}`;
  return { columns, raw };
}
