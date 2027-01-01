/**
 * What the card reader has to be told, or held to, in code. The model was told
 * most of this in its prompt and still got it wrong, and each sentence added to
 * the prompt changed cards that were right (2026-12-27). So the facts go in with
 * the thread, and an answer that breaks a rule is sent back once with the reason
 * (lead-next.ts), then replaced by the fixed card here.
 *
 * Pure functions: no network, no database.
 */

import type { CorrespondenceEntry, LeadRow } from "./lead-db";
import { ownWords } from "./lead-identity";
import { isPartnerEmail, isPortalEmail } from "./portal-self";

const time = (iso: string) => new Date(iso).getTime();
const day = (t: number | string) => new Date(t).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric" }).replace(",", "");
const written = (e: CorrespondenceEntry) => e.type !== "call" && e.type !== "note";
const sentences = (s: string) => s.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean);

// ---------------------------------------------------------------- photos

export type Arrival = { at: number; kind: "photo" | "file"; name?: string };

/**
 * When a stored photo or file reached us. Nothing saves that date, but the stored
 * name starts with the message it came in: a Gmail id (its first 11 hex digits are
 * the time in milliseconds), a text message's id, or a plain time. Failing those,
 * the time the link was signed, which is when it was stored.
 */
function arrivedAt(path: string, url: string, entries: CorrespondenceEntry[]): number | null {
  const file = path.split("/").slice(1).join("/").replace(/^files\//, "");
  const ok = (t: number) => t > Date.UTC(2020, 0, 1) && t < Date.UTC(2100, 0, 1);
  const gmail = file.match(/^(1[0-9a-f]{10})[0-9a-f]{5}-/)?.[1];
  if (gmail && ok(parseInt(gmail, 16))) return parseInt(gmail, 16);
  const text = file.match(/^(AC[0-9a-f]{32})/)?.[1];
  const entry = text && entries.find((e) => e.id === text);
  if (entry && Number.isFinite(time(entry.at))) return time(entry.at);
  const ms = file.match(/^(\d{13})-/)?.[1];
  if (ms && ok(Number(ms))) return Number(ms);
  try {
    const claims = JSON.parse(Buffer.from(url.split("token=")[1].split(".")[1], "base64url").toString("utf8")) as { iat?: unknown };
    if (typeof claims.iat === "number" && ok(claims.iat * 1000)) return claims.iat * 1000;
  } catch {
    /* no readable link */
  }
  return null;
}

/** Every photo and file the customer sent, oldest first, as of `now`. */
export function arrivals(lead: Pick<LeadRow, "photos" | "raw">, entries: CorrespondenceEntry[], now = new Date()): Arrival[] {
  const out: Arrival[] = [];
  for (const url of Array.isArray(lead.photos) ? lead.photos : []) {
    const path = typeof url === "string" ? url.match(/lead-photos\/([^?]+)/)?.[1] : undefined;
    const at = path ? arrivedAt(path, url, entries) : null;
    if (at) out.push({ at, kind: "photo" });
  }
  const files = (Array.isArray(lead.raw?.files) ? lead.raw.files : []) as { path?: unknown; url?: unknown; name?: unknown; from?: unknown; added_at?: unknown }[];
  for (const f of files) {
    const from = typeof f?.from === "string" ? f.from : "";
    if (!f || isPortalEmail(from) || isPartnerEmail(from)) continue;
    const at = (typeof f.path === "string" ? arrivedAt(f.path, String(f.url ?? ""), entries) : null) ?? (typeof f.added_at === "string" ? time(f.added_at) : NaN);
    if (Number.isFinite(at)) out.push({ at, kind: "file", name: typeof f.name === "string" ? f.name : undefined });
  }
  return out.filter((a) => a.at <= now.getTime()).sort((a, b) => a.at - b.at);
}

/** One line for the thread the model reads; empty when nothing was sent. */
export function arrivalsLine(list: Arrival[]): string {
  if (!list.length) return "";
  const days = new Map<string, number>();
  for (const a of list.filter((x) => x.kind === "photo")) days.set(day(a.at), (days.get(day(a.at)) ?? 0) + 1);
  const parts = [...days].map(([d, n]) => `${n} photo${n === 1 ? "" : "s"} on ${d}`);
  for (const f of list.filter((x) => x.kind === "file").slice(-5)) parts.push(`file "${(f.name || "document").slice(0, 80)}" on ${day(f.at)}`);
  return `Already received from the customer: ${parts.slice(-8).join("; ")}`;
}

const PHOTO = /\b(photos?|pictures?|pics?|images?)\b/i;
const ASKS_PHOTO = /\b(send|share|text|email|provide|forward|attach|get|see|need|have|sending|sharing)\b[^.!?]{0,90}\b(photos?|pictures?|pics?|images?)\b/i;
// A later ask for others: "a few more photos", "a photo of the gate", "close-ups".
const OTHER_PHOTOS = /\b(more|another|additional|other|different|extra|also|close-?ups?|overview|overall|of (the|your|that|this|each))\b/i;
// "I will send the photos tomorrow" or "no photos yet" beside a form does not make the form a photo.
const LATER = /\b(?:will|i['\u2019]?ll|we['\u2019]?ll|going to|later|tomorrow|soon|separate(?:ly)?|when i|once i|no|not|yet|without)\b|n['\u2019]t\b/i;
const bringsPhotos = (e: CorrespondenceEntry) => sentences(ownWords(e.body || "")).some((s) => PHOTO.test(s) && !LATER.test(s));
const asksPhotos = (e: CorrespondenceEntry) => sentences(ownWords(e.body || "")).filter((s) => ASKS_PHOTO.test(s));

/**
 * The photos Chris asked for (or the customer promised) are here, and nothing
 * Chris wrote since deals with them. He has asked again for a PDF he already had.
 * Null when they are not, or when his later message asks for different ones.
 */
export function photosIn(real: CorrespondenceEntry[], list: Arrival[]): { at: number; what: string } | null {
  const ask = real.find((e) => written(e) && asksPhotos(e).length);
  if (!ask) return null;
  const since = time(ask.at) + 2 * 60_000;
  const got = list.filter((a) => a.at > since && (a.kind === "photo" || real.some((e) => e.direction === "in" && Math.abs(time(e.at) - a.at) < 2 * 86_400_000 && bringsPhotos(e))));
  const last = got.at(-1);
  if (!last) return null;
  for (const e of real) {
    if (e.direction !== "out" || time(e.at) <= last.at) continue;
    const asks = written(e) ? asksPhotos(e) : [];
    if (!asks.length || asks.some((s) => OTHER_PHOTOS.test(s))) return null;
  }
  const n = got.filter((a) => a.kind === "photo").length;
  return { at: last.at, what: n ? `${n} photo${n === 1 ? "" : "s"}` : "file with photos" };
}

/**
 * What Chris has not dealt with yet: sent after his last message, or after he asked
 * and then asked again. Listing photos he answered long ago changed cards that were
 * right (2027-01-01), so the reader hears only about these.
 */
export function unanswered(real: CorrespondenceEntry[], list: Arrival[]): Arrival[] {
  const from = askedAgain(real, list) ? real.find((e) => written(e) && asksPhotos(e).length) : real.filter((e) => e.direction === "out" && written(e)).at(-1);
  return from ? list.filter((a) => a.at > time(from.at)) : list;
}

/** Chris's newest word only asks for photos he already has, so he still owes the answer. */
export function askedAgain(real: CorrespondenceEntry[], list: Arrival[]): boolean {
  const last = real.at(-1);
  return Boolean(last && last.direction === "out" && written(last) && photosIn(real, list) && asksPhotos(last).length);
}

// --------------------------------------------------------------- partner

/** The outside partner (portal-self.ts) in this thread, by the first name on their email. */
export function partnerName(entries: CorrespondenceEntry[]): string | null {
  for (const e of entries) {
    for (const m of (e.body || "").matchAll(/\b([A-Z][a-z][\w'\u2019-]*)(?: +[A-Z][\w'\u2019.-]*)* *<([^>\s]+@[^>\s]+)>/g)) if (isPartnerEmail(m[2])) return m[1];
  }
  return null;
}

/**
 * A customer's email to the partner that only reached us as a copy: it answers the
 * partner's email, or names them in the greeting. One that greets Chris too is his.
 */
export function isToPartner(body: string | null | undefined, partner: string | null): boolean {
  if (!partner || !body) return false;
  const words = ownWords(body).replace(/\r/g, "").replace(/([^\n])\n(?!\n)/g, "$1 ");
  const hail = (name: string) => new RegExp(`(?:^|[.!?]\\s+|\\n\\s*|\\b(?:hi|hello|hey|dear|thanks|thank you|morning|afternoon|evening)[, ]+(?:[a-z]+ and )?)${name.replace(/[^\w]/g, ".")}\\s*(?:[,.!:\\n-]|and\\b|$)`, "i");
  if (hail("chris").test(words)) return false;
  if (hail(partner).test(words)) return true;
  const author = body.replace(/^[\s>]+/gm, "").match(/^On\s[^<]{4,200}<([^>\s]+@[^>\s]+)>\s*wrote:|^\*?From:\*?\s[^<\n]*<([^>\s]+@[^>\s]+)>/im);
  return Boolean(author && isPartnerEmail(author[1] || author[2]));
}

/** The request text without the later emails, folded in on a merge, that were written to the partner. */
export function withoutPartnerMail(message: string | null, partner: string | null): string | null {
  if (!message || !partner) return message;
  return message.split(/(?=\n\n--- \d{4}-\d{2}-\d{2}, via [^\n]+ ---\n)/).filter((p, i) => i === 0 || !isToPartner(p.replace(/^\n\n---[^\n]*---\n/, ""), partner)).join("");
}

const flat = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** The words a visit rests on were written to the partner, and nowhere else. */
export function saidToPartner(evidence: string | null, real: CorrespondenceEntry[], partner: string | null): boolean {
  if (!evidence || !partner) return false;
  const holds = real.filter((e) => flat(ownWords(e.body || "")).includes(flat(evidence)));
  return holds.length > 0 && holds.every((e) => e.direction === "in" && isToPartner(e.body, partner));
}

// ------------------------------------------------------------------ call

const CALL = /\b(?:i['\u2019]?ll|i will|i['\u2019]?m going to|i can|we['\u2019]ll|we will|let me)\s+(?:(?:try|be sure|plan)\s+to\s+)?(?:give you (?:a|another) (?:quick )?(?:call|ring)|(?:call|phone|ring)\s+(?:you|back|him|her|them|tomorrow|today|tonight|at|on|around)\b)/i;
// "Send a time and I'll call you" waits on the customer.
const DEPENDS = /\b(if|once|when|after|as soon as|unless|let me know|send me|what time)\b/i;

const NO_CALL = /\bno need (?:to|for a) call\b|\b(?:don['\u2019]?t|do not) (?:need to )?call\b|\b(?:cancel|skip|instead of) (?:the|our|a) call\b|\b(?:email|text) (?:me )?instead\b|(?:\bnot|n['\u2019]t) (?:going to )?(?:work|available|free|a good time|make it|talk)\b|\blet you know when\b|\breschedul|\b(?:another|different|better) (?:time|day)\b/i;
const ASKS_WHEN = /\b(?:what|which) (?:time|day)|\bwhen (?:are|is|would|works)\b|\b(?:does|do|would) (?:that|this|any|either)\b[^.!?]{0,30}\bwork\b|\blet me know (?:what|when|which|a (?:good )?time|if (?:that|this))/i;

/** Chris's newest written message promises a call and no call is on record since. */
export function promisedCall(real: CorrespondenceEntry[]): { words: string; at: string } | null {
  const i = real.map((e) => e.direction).lastIndexOf("out");
  const last = real[i];
  if (!last || !written(last) || real.slice(i + 1).some((e) => e.type === "call" || NO_CALL.test(ownWords(e.body || "")))) return null;
  const words = ownWords(last.body || "");
  // Portal's missed-call text, saved before automatic texts were labelled.
  if (/sorry i missed your call/i.test(words)) return null;
  const all = sentences(words);
  const at = all.findIndex((x) => CALL.test(x) && !DEPENDS.test(x));
  // "I can call you tomorrow. What time works?" waits on the customer too.
  if (all.slice(at + 1).some((x) => ASKS_WHEN.test(x))) return null;
  const s = all[at];
  return s ? { words: s.slice(0, 160), at: last.at } : null;
}

// ------------------------------------------------------------------ lost

const OTHER_CREW = "(?:someone|somebody|(?:(?:a|an|another|other|different)\\s+)(?:\\w+\\s+){0,2}(?:contractor|company|crew|builder|mason|vendor|bid|bidder|quote))";
const CUSTOMER_NO = new RegExp(
  [
    "(?:\\bnot|\\bwon['\u2019]?t|\\baren['\u2019]?t|\\bisn['\u2019]?t) (?:going to |gonna |planning to |be )*(?:proceed(?:ing)?|mov(?:e|ing) forward|go(?:ing)? (?:forward|ahead)|pursu(?:e|ing)|need(?:ing)? you)\\b",
    "\\bnot interested\\b",
    `\\b(?:found|hired|chose|chosen|selected|picked|went with|going with|gone with|go with) ${OTHER_CREW}\\b`,
    "\\bdifferent direction\\b",
    "\\bdecided (?:not to (?:proceed|move|go|do|hire|pursue|continue|build|have)|against (?:it|this|doing|having|moving|going|hiring|the (?:project|job|work)))\\b",
    "\\bno longer (?:need|looking|interested|want|require|planning)",
    "\\bwithdraw(?:ing|n)?\\b",
    "\\bcancel(?:l?ed|l?ing)?\\b(?![^.!?]*\\b(?:visit|appointment|meeting|call|walk-?through|today|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\\b)",
    "\\b(?:going to|gonna|have to|we['\u2019]?ll|i['\u2019]?ll|will) pass\\b(?! (?:this|it|that|them|your|the|along))",
    "\\b(?:out of|over|above|beyond|outside) (?:of )?(?:my|our|the)? ?budget\\b",
    "\\b(?:cost prohibitive|too expensive|can['\u2019]?t afford|not in (?:my|our|the) budget)\\b",
    "\\bkeep you in mind\\b",
    "\\b(?:don['\u2019]?t|do not) (?:need|want) (?:you\\b|your\\b|an? (?:estimate|quote)|(?:the|this) (?:work|job|project|estimate|quote)|(?:it|this) (?:done|anymore|any more))",
    "\\bno,? thank",
  ].join("|"),
  "i"
);
// "We can't move forward until the survey is done" is a wait, and a question is an opening.
const NOT_A_NO = /\b(?:until|unless|before)\b|\?$/i;
const CHRIS_NO = new RegExp(
  [
    "\\b(?:don['\u2019]?t|do not) (?:do|serve|service|work|take|offer)\\b",
    "\\boutside (?:of )?(?:the|our|my)\\b[^.!?]{0,30}\\b(?:area|scope)\\b",
    "\\bnot (?:a|the) (?:good|right|great|best)?\\s*(?:fit|crew|company|contractor)\\b",
    "\\b(?:not|won['\u2019]?t|unable|can['\u2019]?t|cannot|can not)\\b[^.!?]{0,25}\\b(?:able to (?:help|take|do|bid|provide|offer)|take (?:on|this)|help (?:with|you)|bid|do this (?:job|project|work|one))\\b",
    "\\b(?:have to|going to|need to|will|must) (?:pass|decline)\\b",
    // Sent on to somebody else: "a structural engineer who would be a great fit for this job".
    "\\b(?:who|he|she|they|engineer|contractor|company) would be a (?:good|great|better) fit for (?:this|your|the)\\b",
  ].join("|"),
  "i"
);

/** Someone said no in so many words: the customer turned the job down, or Chris did. */
export function saidNo(real: CorrespondenceEntry[]): boolean {
  return real.some((e) => {
    if (!written(e)) return false;
    const all = sentences(ownWords(e.body || "").replace(/\s+/g, " "));
    return all.some((s) => (e.direction === "in" ? CUSTOMER_NO.test(s) && !NOT_A_NO.test(s) : CHRIS_NO.test(s)));
  });
}

/** The customer ended it politely ("Appreciate the input! Cheers") or with a threat: nothing to answer, but not a no. */
export function signedOff(real: CorrespondenceEntry[]): boolean {
  const last = real.at(-1);
  const w = last && last.direction === "in" && written(last) ? ownWords(last.body || "").trim() : "";
  if (/\b(lawyers?|attorneys?)\b/i.test(w)) return w.length < 160 && !/\?|\b(?:can|could|would) you\b/i.test(w);
  if (/\b(?:please|send (?:me|us|over|the)|(?:can|could|would) you|call (?:me|us)|waiting (?:for|on))\b/i.test(w)) return false;
  return Boolean(w) && w.length < 160 && !w.includes("?") && /\b(thanks|thank you|cheers|appreciate)\b/i.test(w);
}

// ------------------------------------------------- asked, and not answered

const WANTS_PRICE = /\b(?:interested in|looking for|looking to get|need|want|would (?:like|love)|can you|could you|can we|please|provide|send)\b[^.!?]{0,80}\b(?:estimates?|quotes?|pricing|bids?)\b/i;

/** The newest message asks for a price and Chris has not written or called since. */
export function priceAsked(real: CorrespondenceEntry[], partner: string | null): CorrespondenceEntry | null {
  const last = real.at(-1);
  if (!last || last.direction !== "in" || !written(last) || isToPartner(last.body, partner)) return null;
  return sentences(ownWords(last.body || "").replace(/\s+/g, " ")).some((s) => WANTS_PRICE.test(s) && !/\b(?:not|no longer|no need)\b|n['\u2019]t\b/i.test(s)) ? last : null;
}

/**
 * The last word on record only agrees to meet ("Confirmed, see you then"). Nothing
 * since says the visit happened, so the visit is still the open item. One lead read
 * "lost", "visited" and "follow up with an estimate" on three tries (2027-01-01).
 */
export function endsOnVisit(real: CorrespondenceEntry[], partner: string | null = null): boolean {
  const last = real.at(-1);
  // "See you then" to the engineer is the engineer's visit.
  if (last && isToPartner(last.body, partner)) return false;
  const w = last && written(last) ? ownWords(last.body || "").replace(/\s+/g, " ").trim() : "";
  return w.length > 0 && w.length < 240 && !/\?|\b(?:please|send|bring|let me know|can you|could you)\b/i.test(w) && /\bsee you (?:then|there|at|on|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i.test(w) && !/\b(?:thanks|thank you) for (?:coming|meeting|stopping|swinging)|\b(?:good|great|nice) (?:to meet|meeting)\b/i.test(w);
}

/** The step says a permit came through and no message does. */
export function unsaidPermit(step: string, real: CorrespondenceEntry[]): boolean {
  const through = /\bpermits?\b[^.;]{0,25}\b(?:approved|issued|granted|in hand)\b|\b(?:approved|issued|granted)\b[^.;]{0,15}\bpermits?\b/i;
  const open = /\b(?:not|yet|once|when|until|if|after|pending|waiting|hope|hoping|should|will)\b|n['\u2019]t\b|\?$/i;
  return through.test(step) && !real.some((e) => sentences(ownWords(e.body || "").replace(/\s+/g, " ")).some((s) => through.test(s) && !open.test(s)));
}

/** Every month-and-day in a text, one way: "September 18", "Sep 18" and "9/18" are all "sep 18". */
function dates(s: string): Set<string> {
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const out = new Set<string>();
  for (const m of s.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})(?!\d)/gi)) out.add(`${m[1].toLowerCase()} ${Number(m[2])}`);
  for (const m of s.matchAll(/\b(1[0-2]|0?[1-9])\/(\d{1,2})\b/g)) out.add(`${months[Number(m[1]) - 1]} ${Number(m[2])}`);
  return out;
}

/** The step names a day found nowhere in the messages (a made-up deadline). `text` is the thread the model read. */
export function unsaidDate(step: string, text: string): boolean {
  const said = dates(text.split("\n").filter((l) => /^\[|^Request from|^Already received/.test(l)).join("\n"));
  return [...dates(step)].some((d) => !said.has(d));
}

export { day as shortSeattleDay };
