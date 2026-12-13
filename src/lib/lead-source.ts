// Where a website lead came from, decided from the ad click IDs, UTM tags and
// referrer it arrived with. Pure (no window), so the browser and submit-lead
// classify the same way: the server re-runs it, so a visitor holding an old
// copy of the site still gets the right label in the CRM.
//
// `heard_about` (the "How did you hear about us?" answer) is the visitor's own
// word and is never read here. "google-search" there is not a tracked source.

export const CLICK_ID_KEYS = ["gclid", "gbraid", "wbraid", "fbclid", "oppref"] as const;
export const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;
export const ATTRIBUTION_KEYS = [...UTM_KEYS, ...CLICK_ID_KEYS] as const;

export type AttributionKey = (typeof ATTRIBUTION_KEYS)[number];

export type AttributionFields = Partial<Record<AttributionKey, string | null>> & {
  /** The referring URL, or "direct". Called http_referrer on the CRM row. */
  referrer?: string | null;
};

/** utm_medium values that mean a click we paid for. */
const PAID_MEDIUMS = new Set(["cpc", "ppc", "paid", "paidsearch", "paid_search", "paid-search", "paid_social", "paidsocial", "display"]);
const SEARCH_MEDIUMS = new Set(["cpc", "ppc", "paidsearch", "paid_search", "paid-search"]);

const lower = (s: string | null | undefined) => (s || "").trim().toLowerCase();

export function referrerHost(referrer: string | null | undefined): string {
  const r = (referrer || "").trim();
  if (!r || r === "direct") return "";
  try {
    return new URL(r).hostname.toLowerCase();
  } catch {
    return "";
  }
}

const isChatGptHost = (h: string) => /(^|\.)(chatgpt\.com|chat\.openai\.com|openai\.com)$/.test(h);
const isGoogleSearchHost = (h: string) => /^(www\.)?google\.[a-z.]+$/.test(h);

function fromChatGpt(a: AttributionFields): boolean {
  return /chatgpt|openai/.test(lower(a.utm_source)) || isChatGptHost(referrerHost(a.referrer));
}

/**
 * A click we paid for: a Google click ID (gclid, or gbraid/wbraid from iOS
 * apps), a ChatGPT ad (oppref), or a paid utm_medium. fbclid alone is not
 * paid: Meta adds it to every outbound link, organic Instagram bio links too.
 */
export function isPaidClick(a: AttributionFields): boolean {
  return Boolean(a.gclid || a.gbraid || a.wbraid || a.oppref || PAID_MEDIUMS.has(lower(a.utm_medium)));
}

/** Any outside signal: a click ID, a UTM tag, or a referring website. */
export function hasSource(a: AttributionFields): boolean {
  return ATTRIBUTION_KEYS.some((k) => (a[k] || "").trim()) || Boolean(referrerHost(a.referrer));
}

/**
 * The readable source saved as `lead_source`. Labels, in order of precedence:
 * "Google Ads", "ChatGPT Ads", "ChatGPT organic", "Google organic",
 * "Referral: <host>", "Direct / Organic". Other tagged links keep the old
 * "source / medium / campaign" form ("ig / social").
 */
export function classifyLeadSource(a: AttributionFields): string {
  const source = (a.utm_source || "").trim();
  const medium = lower(a.utm_medium);
  const chatgpt = fromChatGpt(a);

  if (a.gclid || a.gbraid || a.wbraid) return "Google Ads";
  if (a.oppref || (medium === "paid" && (chatgpt || !source))) return "ChatGPT Ads";
  if (SEARCH_MEDIUMS.has(medium) && (!source || /google/i.test(source))) return "Google Ads";
  if (chatgpt) return "ChatGPT organic";
  if (source) return [source, a.utm_medium, a.utm_campaign].map((s) => (s || "").trim()).filter(Boolean).join(" / ");
  if (a.fbclid) return "Meta (fbclid)";
  const host = referrerHost(a.referrer);
  if (isGoogleSearchHost(host)) return "Google organic";
  if (host) return `Referral: ${host}`;
  return "Direct / Organic";
}

/**
 * Attribution for a PostHog event. No name, email, phone or address: the
 * referrer is cut to its host and the landing page to its path.
 */
export function analyticsProps(p: Record<string, string | undefined>): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = { lead_source: p.lead_source };
  for (const k of ATTRIBUTION_KEYS) if (p[k]) out[k] = p[k];
  const host = referrerHost(p.http_referrer);
  if (host) out.referrer_host = host;
  if (p.landing_page) out.landing_path = p.landing_page.split(/[?#]/)[0];
  return out;
}
