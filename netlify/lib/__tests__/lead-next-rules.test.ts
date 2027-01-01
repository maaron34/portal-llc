import { afterEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

// A made-up partner: this repo is public, so the real one is only a hash.
const PARTNER = "pat@engineer.test";
vi.mock("../portal-self", async (load) => {
  const real = await load<typeof import("../portal-self")>();
  return { ...real, isPartnerEmail: (e: string | null | undefined) => (e || "").trim().toLowerCase() === PARTNER || real.isPartnerEmail(e) };
});

import type { CorrespondenceEntry } from "../lead-db";
import { enforceWaiting, readNext, transcript } from "../lead-next";
import { arrivals, arrivalsLine, askedAgain, isToPartner, partnerName, photosIn, promisedCall, saidNo, saidToPartner, signedOff, unanswered, unsaidDate, withoutPartnerMail, priceAsked, unsaidPermit, endsOnVisit } from "../lead-next-rules";

const NOW = new Date("2027-01-01T20:00:00Z");
type Over = { id?: string; at?: string; direction?: "in" | "out"; type?: string; source?: string; body?: string };
let n = 0;
const msg = (o: Over) => ({ id: o.id ?? `m${n++}`, at: "2026-12-17T16:00:00Z", direction: "in", type: "email", source: "email", body: "hello", ...o }) as never;
const jwt = (iso: string) => `x.${Buffer.from(JSON.stringify({ iat: Date.parse(iso) / 1000 })).toString("base64url")}.y`;
const url = (file: string, stored = "2026-12-31T22:00:00Z") => `https://x.supabase.co/storage/v1/object/sign/lead-photos/lead-1/${file}?token=${jwt(stored)}`;
const gmail = (iso: string) => Date.parse(iso).toString(16) + "a2b1c";
const photo = (iso: string) => url(`${gmail(iso)}-habc-IMG.jpg`);

describe("when photos and files arrived", () => {
  it("reads the time from a Gmail id, a text message, a plain time, or the signed link", () => {
    const text = "AC" + "0".repeat(32);
    const got = arrivals(
      { photos: [photo("2026-12-31T21:10:00Z"), url(`${text}-0-h1-quo.jpg`), url(`${Date.parse("2026-12-20T00:00:00Z")}-x-IMG.jpeg`), url("web/0", "2026-12-05T18:00:00Z")], raw: {} },
      [msg({ id: text, at: "2026-12-10T18:00:00Z" })],
      NOW
    );
    expect(got.map((a) => new Date(a.at).toISOString().slice(0, 10))).toEqual(["2026-12-05", "2026-12-10", "2026-12-20", "2026-12-31"]);
  });
  it("dates a file, leaves out the partner's and Portal's own, and anything after the replay time", () => {
    const f = (from: string, iso: string) => ({ name: "scope.pdf", path: `lead-1/files/${gmail(iso)}-scope.pdf`, from });
    const raw = { files: [f("c@x.test", "2026-12-14T17:00:00Z"), f(PARTNER, "2026-12-15T17:00:00Z"), f("chris@buildwithportal.com", "2026-12-15T17:00:00Z"), f("c@x.test", "2027-02-01T17:00:00Z")] };
    expect(arrivalsLine(arrivals({ photos: [], raw }, [], NOW))).toBe('Already received from the customer: file "scope.pdf" on Mon Dec 14');
  });
  it("adds nothing when there is nothing", () => expect(arrivalsLine([])).toBe(""));
  it("survives a broken link", () => expect(arrivals({ photos: [url("web/0").split("?")[0], "junk"], raw: {} }, [], NOW)).toEqual([]));
});

describe("photos that are already in", () => {
  const ask = msg({ at: "2026-12-12T20:00:00Z", direction: "out", body: "Please send the photos when you get a chance." });
  const pdf = [{ at: Date.parse("2026-12-14T16:40:00Z"), kind: "file" as const, name: "scope.pdf" }];
  const sent = msg({ at: "2026-12-14T16:40:30Z", body: "Attached is a pdf with notes on photos of the site." });
  const again = msg({ at: "2026-12-17T20:00:00Z", direction: "out", body: "Please feel free to send over the photos whenever you have them." });
  it("sees them after Chris asked, and when he asks again", () => {
    expect(photosIn([ask, sent], pdf)?.what).toBe("file with photos");
    expect(askedAgain([ask, sent, again], pdf)).toBe(true);
  });
  it("does not count them before he asked, when he wants others, or once he answered", () => {
    expect(photosIn([again], pdf)).toBeNull();
    expect(photosIn([ask, sent, msg({ at: "2026-12-17T20:00:00Z", direction: "out", body: "Could you send a few more photos of the side gate?" })], pdf)).toBeNull();
    expect(photosIn([ask, sent, msg({ at: "2026-12-17T20:00:00Z", direction: "out", body: "My rough estimate is $4,000." })], pdf)).toBeNull();
  });
  it("does not take a plain contract file for photos", () => expect(photosIn([ask, msg({ at: "2026-12-14T16:40:30Z", body: "Here is the HOA form." })], pdf)).toBeNull());
  it("are told to the reader only while Chris has not answered them", () => {
    expect(unanswered([ask, sent], pdf)).toHaveLength(1);
    expect(unanswered([ask, sent, again], pdf)).toHaveLength(1);
    expect(unanswered([ask, sent, msg({ at: "2026-12-17T20:00:00Z", direction: "out", body: "My rough estimate is $4,000." })], pdf)).toHaveLength(0);
    expect(unanswered([sent], pdf)).toHaveLength(1);
  });
  it("keeps the price on Chris although he wrote last", () => {
    const card = { action: "estimate" as const, next_step: "Send the price.", visit_at: null, evidence: null, suggest_stage: null };
    expect(enforceWaiting(card, [ask, sent, again], "Sam Lee", pdf).action).toBe("estimate");
    expect(enforceWaiting(card, [ask, sent, again], "Sam Lee").action).toBe("waiting");
  });
});

describe("a promised call", () => {
  const out = (body: string, over: Over = {}) => msg({ direction: "out", type: "text", source: "chris-cell", body, ...over });
  it("is found", () => {
    for (const b of ["I'll call you at noon today - thanks", "Ill call you tomorrow", "I will give you a call Friday.", "Sounds good. I'll try to call you around 3."]) expect(promisedCall([out(b)]), b).not.toBeNull();
  });
  it("is not read into a condition, another use of call, or the missed-call text", () => {
    for (const b of ["Send me a good time and I'll call you.", "Once I have the plans I'll call you.", "Please call me when you can.", "I'll call it a day.", "Sorry I missed your call. I'll call you back shortly."]) expect(promisedCall([out(b)]), b).toBeNull();
  });
  it("ends with a call or a later message from Chris, not with a thank-you", () => {
    const p = out("I'll call you at noon today");
    expect(promisedCall([p, msg({ type: "call", at: "2026-12-17T20:00:00Z" })])).toBeNull();
    expect(promisedCall([p, out("Good talking to you", { at: "2026-12-17T21:00:00Z" })])).toBeNull();
    expect(promisedCall([p, msg({ type: "text", body: "Great, thanks" })])).not.toBeNull();
  });
});

describe("a no", () => {
  it("is one in the words people used", () => {
    for (const b of ["we are not going to proceed with the quote", "We found a contractor for this job", "Sorry we have already found someone", "over budget for us, so we are going to pass", "that's a bit out of my budget", "29 stairs is cost prohibitive", "I've decided to move forward in a different direction", "I am no longer looking for bids"]) expect(saidNo([msg({ body: b })]), b).toBe(true);
    for (const b of ["We focus on concrete so this is not a good fit for us.", "We do not do work in that area at this time", "is outside the area we serve, so we're not the right crew", "we are not going to be able to take on this project", "I recommend an engineer who would be a great fit for this job."]) expect(saidNo([msg({ direction: "out", body: b })]), b).toBe(true);
  });
  it("is not silence, a deadline, a confirmed visit, or one quoted from somebody else", () => {
    for (const b of ["Please respond by Friday, September 18 at 12:00 noon.", "Perfect, see you then!", "the shed is 6' x 5'", "If I do not hear back I will assume you are busy.", "Hi\n\nOn Mon, Dec 1, 2026 at 9:00 AM X <x@y.test> wrote:\n> we are going to pass"]) expect(saidNo([msg({ body: b })]), b).toBe(false);
    expect(saidNo([msg({ direction: "out", body: "Confirmed, see you then." })])).toBe(false);
  });
  it("spots a date nobody wrote", () => {
    const t = "Calendar (Seattle): Mon, Jan 4\n[Tue, Sep 15, 2026, 4:27 PM] Customer (email): respond by Friday, September 18, or 11/10";
    expect(unsaidDate("Respond by Jan 4.", t)).toBe(true);
    for (const s of ["Deadline Sep 18 passed.", "Visit Tue, Nov 10 at noon.", "Send a price."]) expect(unsaidDate(s, t), s).toBe(false);
  });
  it("knows a polite ending from a request", () => {
    expect(signedOff([msg({ body: "Gotcha, appreciate the input! Cheers" })])).toBe(true);
    expect(signedOff([msg({ body: "Thanks, can you come Tuesday?" })])).toBe(false);
  });
});

describe("mail to the engineer", () => {
  const thread = [msg({ at: "2026-12-17T18:00:00Z", body: "Good morning Pat,\n\nWhat day works?\n\nOn Thu, Dec 17, 2026 at 11:02 AM Pat Doe <pat@engineer.test>\nwrote:\n\n> I can visit." })];
  it("is told from mail to Chris", () => {
    const p = partnerName(thread);
    expect(p).toBe("Pat");
    for (const b of ["Hi Pat,\nCould we meet Thursday?", "Thanks, Pat. See you at 10 on 1/6/27", "Hello,\njust letting you both know.\n\nPat, sorry for the back and forth.", "Okay, that works.\n\nOn Thu, Dec 17, 2026 at 1:29 PM Pat Doe <pat@engineer.test>\nwrote:\n\n> Wednesday works"]) expect(isToPartner(b, p), b).toBe(true);
    for (const b of ["Thank you for all this. Looking forward to working with you and\nPat.", "Hi Chris and Pat,\nThanks for calling.", "Hi Chris,\nPat is coming at 10.", "See you at 10"]) expect(isToPartner(b, p), b).toBe(false);
  });
  it("is labelled, and left out of the request text", () => {
    const t = transcript({ created_at: "2026-11-21T17:00:00Z", message: null, stage: "contacted", name: "Lee", raw: {} }, thread, NOW, [], "Pat");
    expect(t).toContain("Customer to Pat, an outside engineer, not to Chris (email)");
    expect(withoutPartnerMail("Wall is cracked.\n\n--- 2026-12-31, via email ---\nThanks, Pat. See you at 10\n\n--- 2026-12-31, via the website ---\nAlso steps", "Pat")).toBe("Wall is cracked.\n\n--- 2026-12-31, via the website ---\nAlso steps");
  });
  it("only counts words found nowhere in Chris's own thread", () => {
    const e = [...thread, msg({ body: "Thanks, Pat. See you at 10" })];
    expect(saidToPartner("See you at 10", e, "Pat")).toBe(true);
    expect(saidToPartner("See you at 10", [...e, msg({ body: "Hi Chris, See you at 10" })], "Pat")).toBe(false);
  });
});

describe("the whole read", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  const read = async (answers: object[], correspondence: unknown[], over: object = {}) => {
    vi.stubEnv("OPENROUTER_API_KEY", "k");
    const sent: string[] = [];
    let i = 0;
    vi.stubGlobal("fetch", async (_u: string, init: { body: string }) => {
      sent.push(init.body);
      const a = answers[Math.min(i++, answers.length - 1)];
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ visit_at: null, evidence: null, suggest_stage: null, ...a }) } }] }));
    });
    const card = await readNext({ created_at: "2026-11-01T00:00:00Z", message: null, stage: "contacted", name: "Sam Lee", email: "s@x.test", raw: {}, photos: [], correspondence, ...over } as never, { now: NOW });
    return { card: card as Exclude<typeof card, "failed">, sent };
  };
  const call = [msg({ direction: "out", type: "text", source: "chris-cell", at: "2026-12-17T15:55:00Z", body: "I'll call you at noon today" })];
  const lost = { action: "closed", next_step: "Lead inactive. No response.", suggest_stage: "lost" };

  it("asks once more and uses an answer that holds", async () => {
    const { card, sent } = await read([{ action: "waiting", next_step: "Waiting on Sam." }, { action: "call_back", next_step: "Call Sam Lee Thu Dec 17 at noon about the stairs." }], call);
    expect(card).toMatchObject({ action: "call_back", next_step: "Date passed: Call Sam Lee Thu Dec 17 at noon about the stairs." });
    expect(sent).toHaveLength(2);
  });
  it("falls back to a plain card when the second answer is no better", async () => {
    expect((await read([{ action: "waiting", next_step: "Waiting on Sam." }], call)).card).toMatchObject({ action: "call_back", next_step: "Date passed: Call Sam Lee Thu Dec 17 at noon." });
    expect((await read([lost], [msg({ at: "2026-09-09T23:00:00Z", body: "need a slab 7 by 6" })])).card).toMatchObject({ action: "reply", suggest_stage: null, next_step: "Wrote Wed Sep 9 and has no answer on record." });
    expect((await read([lost], [msg({ at: "2026-11-09T14:00:00Z", direction: "out", body: "Confirmed, see you then." })])).card).toMatchObject({ action: "schedule", suggest_stage: null, next_step: "The agreed visit has passed with no word since Mon Nov 9." });
    // A visit still to come is left alone.
    expect((await read([{ action: "waiting", next_step: "Waiting on Sam." }], [msg({ at: "2026-12-31T20:00:00Z", body: "Confirmed, see you at 10am Saturday." })])).card.next_step).not.toMatch(/passed/);
    expect((await read([lost], [msg({ at: "2026-11-09T14:00:00Z", direction: "out", body: "I sent the brochure." })])).card).toMatchObject({ action: "waiting", next_step: "No word since you wrote Mon Nov 9." });
  });
  it("refuses a second answer with an invented deadline", async () => {
    expect((await read([lost, { action: "reply", next_step: "Answer Sam by Jan 4." }], [msg({ at: "2026-09-15T23:00:00Z", body: "Please respond by Friday, September 18." })])).card.next_step).toBe("Wrote Tue Sep 15 and has no answer on record.");
  });
  it("waits on a price that is out, signed for or only thanked for", async () => {
    const opened = [msg({ type: "note", source: "pandadoc", body: "Opened the Portal Services Agreement (PandaDoc)" })];
    expect((await read([lost], opened, { stage: "quoted", raw: { pandadoc_amount: 9000, pandadoc_status: "quoted" } })).card).toMatchObject({ action: "waiting", next_step: "Opened the $9,000 agreement but has not signed.", suggest_stage: null });
    expect((await read([lost], [msg({ body: "Got it. Thank you Chris." })], { stage: "quoted" })).card).toMatchObject({ action: "waiting", next_step: "Waiting on Sam to decide on the price." });
  });
  it("keeps lost after a real no, and asks nothing more", async () => {
    const { card, sent } = await read([{ ...lost, next_step: "Hired someone else." }], [msg({ body: "We found another contractor, thanks." })]);
    expect(card).toMatchObject({ action: "closed", suggest_stage: "lost" });
    expect(sent).toHaveLength(1);
  });
  it("leaves a finished job alone", async () => {
    const { sent } = await read([{ action: "closed", next_step: "Nothing left to do." }], [msg({ body: "see you" })], { stage: "completed" });
    expect(sent).toHaveLength(1);
  });
  it("does not book Chris for the engineer's visit", async () => {
    const mail = [msg({ at: "2026-12-31T23:12:00Z", body: "Thanks, Pat. See you at 10 on 1/6/27\n\n> On Dec 31, 2026, at 5:08 PM, Pat Doe <pat@engineer.test> wrote:\n> See you 10am" })];
    const { card } = await read([{ action: "visit_booked", next_step: "Meet Pat Wed Jan 6 at 10am.", visit_at: "2027-01-06T10:00", evidence: "See you at 10 on 1/6/27" }], mail);
    expect(card).toMatchObject({ action: "waiting", visit_at: null, next_step: "Waiting on the engineer. Pat meets them Wed Jan 6 at 10am." });
  });
  it("tells the reader what arrived and never waits on it", async () => {
    const mail = [msg({ at: "2026-12-28T20:00:00Z", direction: "out", body: "Could you send a few photos of the wall?" }), msg({ at: "2026-12-31T21:09:00Z", body: "(photos)" })];
    const { card, sent } = await read([{ action: "waiting", next_step: "Waiting on photos of the wall." }], mail, { photos: [photo("2026-12-31T21:10:00Z")] });
    expect(sent[0]).toContain("Already received from the customer: 1 photo on Thu Dec 31");
    expect(card).toMatchObject({ action: "estimate", next_step: "Photos are in (Thu Dec 31). Send Sam a price." });
  });
});

it("keeps no partner address in this file's fixtures that is real", () => expect(createHash("sha256").update(PARTNER).digest("hex")).not.toMatch(/^7a6aff/));

describe("gaps the review found (2027-01-01)", () => {
  const m = (over: Partial<CorrespondenceEntry>) => ({ id: String(over.at ?? "x") + (over.direction ?? "in"), at: "2026-12-31T20:00:00Z", direction: "in", type: "email", source: "email", body: "", ...over }) as CorrespondenceEntry;
  it("does not take a form for the photos it promises", () => {
    const ask = m({ at: "2026-12-28T20:00:00Z", direction: "out", body: "Please send a few photos." });
    const pdf = [{ at: Date.parse("2026-12-30T20:00:00Z"), kind: "file" as const, name: "HOA.pdf" }];
    expect(photosIn([ask, m({ at: "2026-12-30T20:00:00Z", body: "Here is the HOA form. I will send the photos tomorrow." })], pdf)).toBeNull();
    expect(photosIn([ask, m({ at: "2026-12-30T20:00:00Z", body: "Attached is a pdf with some notes on photos of the site." })], pdf)).not.toBeNull();
  });
  it("reads a no as a no, and ordinary job talk as job talk", () => {
    for (const body of ["We won't proceed with this project.", "We will not be moving forward.", "We hired a contractor last week.", "We found someone else.", "We went with another company.", "We need to cancel the project.", "I'm going to pass on this.", "We don't need the work done anymore.", "We chose a different contractor."]) expect(saidNo([m({ body })]), body).toBe(true);
    for (const body of ["We found a crack in the retaining wall. Can you come look?", "We need to cancel Friday's visit. Can you come Monday instead?", "Let's go with a broom finish.", "We picked a color.", "I'll pass this along to my wife.", "We don't want it to crack.", "We can't move forward until the survey is done.", "I found your company on Google.", "We don't need a permit."]) expect(saidNo([m({ body })]), body).toBe(false);
    expect(saidNo([m({ direction: "out", body: "I won't be able to make it Friday." })])).toBe(false);
  });
  it("leaves an offered call with the customer until they answer", () => {
    expect(promisedCall([m({ direction: "out", body: "I can call you tomorrow. What time works?" })])).toBeNull();
    expect(promisedCall([m({ direction: "out", body: "I'll call you at noon today - thanks Chris" })])).not.toBeNull();
  });
  it("sees the request in a short thank-you", () => {
    expect(signedOff([m({ body: "Please send the estimate. Thanks!" })])).toBe(false);
    expect(signedOff([m({ body: "Appreciate the input! Cheers" })])).toBe(true);
  });
  it("finds a new price request nobody answered", () => {
    const quote = m({ at: "2026-12-04T20:00:00Z", direction: "out", body: "The stairs are $9,000." });
    const more = m({ at: "2026-12-15T20:00:00Z", body: "We have a new project. She is interested in 3 separate concrete estimates." });
    expect(priceAsked([quote, more], null)?.at).toBe("2026-12-15T20:00:00Z");
    expect(priceAsked([quote, more, m({ at: "2026-12-16T20:00:00Z", direction: "out", body: "Will do." })], null)).toBeNull();
    expect(priceAsked([quote, m({ at: "2026-12-15T20:00:00Z", body: "Thanks for the estimate. We will let you know." })], null)).toBeNull();
    expect(priceAsked([m({ body: "Hi Pat, I would like an estimate for the drawings." })], "Pat")).toBeNull();
  });
  it("does not accept a permit nobody said was approved", () => {
    expect(unsaidPermit("Permit approved. Confirm the work date.", [m({ body: "Could you sign this so I can continue processing the permit?" })])).toBe(true);
    expect(unsaidPermit("Permit approved. Confirm the work date.", [m({ body: "Good news, the permit was issued today." })])).toBe(false);
    expect(unsaidPermit("Apply for the permit.", [])).toBe(false);
  });
  it("holds on the second review's cases", () => {
    for (const body of ["We decided not to use pavers. Please quote concrete instead.", "We decided against pavers."]) expect(saidNo([m({ body })]), body).toBe(false);
    for (const body of ["We decided not to do the project.", "We decided against it.", "We decided not to move forward."]) expect(saidNo([m({ body })]), body).toBe(true);
    expect(saidNo([m({ direction: "out", body: "We only do concrete, so this driveway is a good fit." })])).toBe(false);
    for (const body of ["The permit has not been approved yet.", "Once the permit is approved we can start."]) expect(unsaidPermit("Permit approved. Confirm the work date.", [m({ body })]), body).toBe(true);
    expect(signedOff([m({ body: "Can you send the agreement to my attorney for review?" })])).toBe(false);
    expect(signedOff([m({ body: "You will hear from my lawyer." })])).toBe(true);
    expect(priceAsked([m({ body: "We do not need another estimate. We will review yours this weekend." })], null)).toBeNull();
    const call = m({ at: "2026-12-30T20:00:00Z", direction: "out", body: "I'll call you at noon tomorrow." });
    expect(promisedCall([call, m({ body: "No need to call tomorrow. I will email the measurements next week." })])).toBeNull();
    expect(promisedCall([call, m({ body: "Great, talk then." })])).not.toBeNull();
  });
  it("holds on the third review's cases", () => {
    const ask = m({ at: "2026-12-28T20:00:00Z", direction: "out", body: "Please send a few photos and the HOA application." });
    const pdf = [{ at: Date.parse("2026-12-30T20:00:00Z"), kind: "file" as const, name: "HOA.pdf" }];
    for (const body of ["Attached is the HOA application. I don't have any photos yet.", "Here is the form, no photos so far."]) expect(photosIn([ask, m({ at: "2026-12-30T20:00:00Z", body })], pdf), body).toBeNull();
    const call = m({ at: "2026-12-30T20:00:00Z", direction: "out", body: "I'll call you tomorrow at noon." });
    for (const body of ["Tomorrow won't work. I'll let you know when I'm free.", "Can we do another day?"]) expect(promisedCall([call, m({ body })]), body).toBeNull();
  });
  it("keeps an agreed visit open when nothing was said after it", async () => {
    const agreed = m({ at: "2026-11-09T14:00:00Z", direction: "out", body: "Confirmed, see you then." });
    expect(endsOnVisit([agreed])).toBe(true);
    expect(endsOnVisit([m({ body: "Hi Pat, see you then!" })], "Pat")).toBe(false);
    for (const body of ["Thanks for coming by today. Looking forward to your estimate. See you soon!", "Thanks for meeting today, see you there.", "Here is the quote: $4,000.", "See you tomorrow at 10am. Can you send proof of insurance before you come?", "See you then. Please send the contract first."]) expect(endsOnVisit([agreed, m({ body })]), body).toBe(false);
  });
});
