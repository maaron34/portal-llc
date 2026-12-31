// Lead attribution: where a visitor came from, kept until they send a form.
//
// Captured on every full page load from the URL (UTM tags, gclid, gbraid,
// wbraid, fbclid, oppref) and document.referrer, and kept in localStorage for
// 90 days, so it survives client-side navigation, the ad pages' links that
// open the main site in a new tab, and a return visit days later.
//
// Two slots, so an old organic visit never outranks a later ad click:
// - portal_ad_click: the LATEST paid click (Google click ID, ChatGPT oppref, or
//   a paid utm_medium). A new paid click replaces it: Google credits the last
//   click, and an offline conversion upload needs the newest gclid.
// - portal_first_touch: the FIRST visit with any outside source (an organic
//   tagged link such as utm_source=chatgpt.com, or a referring website).
// A form sends the ad click when there is one, else the first touch.
// sessionStorage is the fallback when localStorage is blocked.
//
// Our own site as the referrer (a new tab opened from an ad page) is internal
// navigation, not a source.

import {
  ATTRIBUTION_KEYS,
  analyticsProps,
  classifyLeadSource,
  hasSource,
  isPaidClick,
  type AttributionKey,
} from "./lead-source";

const AD_CLICK_KEY = "portal_ad_click";
const FIRST_TOUCH_KEY = "portal_first_touch";
const SESSION_KEY = "portal_attribution";
export const ATTRIBUTION_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export type Attribution = Partial<Record<AttributionKey, string>> & {
  referrer?: string;
  landing_page?: string;
  captured_at?: string;
};

function isOwnSite(referrer: string): boolean {
  try {
    return new URL(referrer).host === window.location.host;
  } catch {
    return false;
  }
}

function readFromUrl(): Attribution {
  const params = new URLSearchParams(window.location.search);
  const attr: Attribution = {};
  for (const key of ATTRIBUTION_KEYS) {
    const value = params.get(key);
    if (value) attr[key] = value;
  }
  const ref = document.referrer || "";
  attr.referrer = ref && !isOwnSite(ref) ? ref : "direct";
  attr.landing_page = window.location.pathname + window.location.search;
  return attr;
}

function isFresh(attr: Attribution): boolean {
  const capturedAt = attr.captured_at ? Date.parse(attr.captured_at) : NaN;
  return !Number.isNaN(capturedAt) && Date.now() - capturedAt <= ATTRIBUTION_TTL_MS;
}

/** This tab's copy, unless missing, unreadable or over 90 days old. */
function readSession(): Attribution | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const attr = JSON.parse(raw) as Attribution;
    return isFresh(attr) ? attr : null;
  } catch {
    return null;
  }
}

/** A saved slot, unless missing, unreadable or over 90 days old. */
function readSlot(key: string): Attribution | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const attr = JSON.parse(raw) as Attribution;
    if (!isFresh(attr)) {
      localStorage.removeItem(key);
      return null;
    }
    return attr;
  } catch {
    return null;
  }
}

function writeSlot(key: string, attr: Attribution): void {
  try {
    localStorage.setItem(key, JSON.stringify(attr));
  } catch {
    // localStorage blocked: the session copy below still holds this tab.
  }
}

/**
 * Before this version, portal_ad_click also held organic tagged links
 * (utm_source=chatgpt.com). Such an entry is a first touch, not an ad click.
 */
function migrateLegacyAdClick(): void {
  const old = readSlot(AD_CLICK_KEY);
  if (!old || isPaidClick(old)) return;
  if (!readSlot(FIRST_TOUCH_KEY)) writeSlot(FIRST_TOUCH_KEY, old);
  try {
    localStorage.removeItem(AD_CLICK_KEY);
  } catch {
    /* ignore */
  }
}

/** Capture this page load's source. Call once on app mount. */
export function captureAttribution(): void {
  if (typeof window === "undefined") return;
  migrateLegacyAdClick();
  const attr = readFromUrl();
  attr.captured_at = new Date().toISOString();
  if (isPaidClick(attr)) writeSlot(AD_CLICK_KEY, attr);
  if (hasSource(attr) && !readSlot(FIRST_TOUCH_KEY)) writeSlot(FIRST_TOUCH_KEY, attr);
  try {
    const existing = readSession();
    if (existing && hasSource(existing) && !isPaidClick(attr)) return;
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(attr));
  } catch {
    // sessionStorage blocked: capture is best effort.
  }
}

export function getAttribution(): Attribution {
  if (typeof window === "undefined") return {};
  const ad = readSlot(AD_CLICK_KEY);
  if (ad && isPaidClick(ad)) return ad;
  const first = readSlot(FIRST_TOUCH_KEY);
  if (first) return first;
  return readSession() ?? readFromUrl();
}

/** Did a paid ad bring this visitor, now or in the last 90 days? Safe to ask before captureAttribution has run. */
export function isAdVisit(): boolean {
  if (typeof window === "undefined") return false;
  return isPaidClick(readFromUrl()) || isPaidClick(getAttribution());
}

/** Human-readable source for the CRM row and Chris's lead email. */
export function leadSourceSummary(attr: Attribution): string {
  return classifyLeadSource(attr);
}

/**
 * Flat, non-empty fields to send with a lead form. Always includes a readable
 * `lead_source`; empty fields are left out.
 */
export function attributionPayload(): Record<string, string> {
  const attr = getAttribution();
  const payload: Record<string, string> = { lead_source: leadSourceSummary(attr) };
  for (const key of ATTRIBUTION_KEYS) {
    if (attr[key]) payload[key] = attr[key] as string;
  }
  // Emitted as `http_referrer` (not `referrer`) so a downstream reader never
  // mistakes the referring website for a referring person.
  if (attr.referrer) payload.http_referrer = attr.referrer;
  if (attr.landing_page) payload.landing_page = attr.landing_page;
  return payload;
}

/** The same attribution for a PostHog event, without any personal details. */
export function attributionAnalytics(payload: Record<string, string> = attributionPayload()): Record<string, string | undefined> {
  return analyticsProps(payload);
}
