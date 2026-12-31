/**
 * Who Portal is, so the CRM never mistakes Chris for a customer.
 *
 * On 2026-11-02 Brian Collins wrote to Chris's personal Gmail
 * (chrisfromportal@gmail.com), the message reached the CRM from that address,
 * and it became a new lead named "Chris Hildebrand". Brian's real lead, which
 * held both of Chris's replies, sat beside it, so the CRM said Chris had not
 * answered. Every check that asks "is this the customer?" should first ask
 * "is this Portal?", and this file is the one list.
 *
 * The same list lives in the Python email reader (portal-photo-ingest.py on
 * reggie-macbook, PORTAL_SELF_EMAILS). Change both together.
 */

import { createHash } from "node:crypto";
import { digits10 } from "./lead-links";

/** Every address Chris or Portal sends from, plus the bots that relay Portal mail. */
export const PORTAL_EMAILS = [
  "chrisfromportal@gmail.com",
  "jchrishildebrand@gmail.com",
  "reggie.ministation@gmail.com",
];
export const PORTAL_DOMAIN = "buildwithportal.com";

/** Chris's cell and Portal's business line (QUO). */
export const PORTAL_PHONES = ["2064193880", "2068296396"];

/** Names that mean Chris or the business, never a customer. */
const PORTAL_NAMES = [
  "chris hildebrand",
  "j chris hildebrand",
  "chris",
  "portal",
  "portal llc",
  "portal concrete",
  "portal seattle concrete",
  "portal leads",
];

export function isPortalEmail(email: string | null | undefined): boolean {
  const e = (email || "").trim().toLowerCase();
  if (!e) return false;
  return e.endsWith("@" + PORTAL_DOMAIN) || PORTAL_EMAILS.includes(e);
}

export function isPortalPhone(phone: string | null | undefined): boolean {
  const d = digits10(phone);
  return Boolean(d) && PORTAL_PHONES.includes(d);
}

export function isPortalName(name: string | null | undefined): boolean {
  const n = (name || "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
  if (!n) return false;
  return PORTAL_NAMES.includes(n) || /\bhildebrand\b/.test(n);
}

/** True when a lead row is really Chris or Portal itself. */
export function isPortalLead(lead: { name?: string | null; email?: string | null; phone?: string | null }): boolean {
  return isPortalEmail(lead.email) || isPortalPhone(lead.phone) || isPortalName(lead.name);
}

/**
 * Outside partners (an engineer Chris refers customers to) who also have a lead
 * of their own. Their emails to Portal's customers land on that lead, and the
 * card showed a partner's own site visit as Chris's (2026-12-30). SHA-256 of the
 * lowercase address, because this repo is public:
 *   printf %s name@example.com | shasum -a 256
 */
const PARTNER_EMAIL_HASHES = ["7a6aff7dc57d25adad89a4be735488dead75892fa59df0386555bb0bff67fd3e"];

export function isPartnerEmail(email: string | null | undefined): boolean {
  const e = (email || "").trim().toLowerCase();
  return Boolean(e) && PARTNER_EMAIL_HASHES.includes(createHash("sha256").update(e).digest("hex"));
}

// The name is capitalized and on the same line: "Good morning,\nPlease send" greets nobody.
const GREETING = /^[\s>]*(?:[Hh]i|[Hh]ello|[Hh]ey|[Dd]ear|[Gg]ood (?:[Mm]orning|[Aa]fternoon|[Ee]vening))[ ,]+(?:(?:Mr|Mrs|Ms|Dr)\.? +)?([A-Z][A-Za-z'\u2019-]+)/gm;
const NOT_A_NAME = /^(there|all|everyone|folks|team|again|and|sir|madam)$/i;

/**
 * A partner's email that is about one of Portal's customers, not the partner's
 * own job: someone else is greeted in it, or someone else wrote in the thread it
 * quotes. `name` is the partner's own name on the lead.
 */
export function isPartnerToCustomer(body: string, partnerEmail: string, name: string | null | undefined): boolean {
  const own = (name || "").toLowerCase().split(/\s+/);
  const isUs = (n: string) => own.includes(n.toLowerCase()) || isPortalName(n);
  // "Lance," alone on the first line greets someone too.
  const first = body.trimStart().match(/^([A-Z][a-z'\u2019-]+),\s*\n/)?.[1];
  const greeted = [...[...body.matchAll(GREETING)].map((m) => m[1]), ...(first ? [first] : [])].filter((n) => !NOT_A_NAME.test(n));
  if (greeted.some((n) => !isUs(n))) return true;
  // Reply headers only: "On ... Name <address> wrote:" and "From: Name <address>".
  const text = body.replace(/^[\s>]+/gm, "");
  const authors = [...text.matchAll(/^On\s[^<]{4,200}<([^>\s]+@[^>\s]+)>\s*wrote:/gim), ...text.matchAll(/^\*?From:\*?\s[^<\n]*<([^>\s]+@[^>\s]+)>/gim)].map((m) => m[1].toLowerCase());
  return authors.some((a) => a !== partnerEmail.trim().toLowerCase() && !isPortalEmail(a));
}
