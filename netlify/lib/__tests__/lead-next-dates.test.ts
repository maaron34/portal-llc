import { describe, expect, it } from "vitest";
import { enforceMoney } from "../lead-money";
import { dateNote, enforceWorkDay, parseNext, transcript, unsaidTime } from "../lead-next";

const SAT = "2026-12-26T19:22:00Z"; // Saturday Dec 26, 11:22am Seattle
const MON = "2026-12-07T20:00:00Z"; // Monday Dec 7, noon Seattle

describe("dates a message means, counted from the day it was written (2026-12-26)", () => {
  it("starts next week on the coming Monday, on a weekend and midweek", () => {
    expect(dateNote("We can get started next week", SAT)).toBe('; "next week" = Mon, Dec 28 to Sun, Jan 3');
    expect(dateNote("next week works", "2026-12-27T20:00:00Z")).toBe('; "next week" = Mon, Dec 28 to Sun, Jan 3');
    expect(dateNote("next week works", "2026-12-23T16:24:00Z")).toBe('; "next week" = Mon, Dec 28 to Sun, Jan 3');
  });

  it("uses the Seattle day, not the UTC one", () => {
    // Sunday 7pm in Seattle is already Monday in UTC.
    expect(dateNote("next week", "2026-12-28T03:00:00Z")).toContain("Mon, Dec 28");
  });

  it("dates a weekday inside or beside next week", () => {
    expect(dateNote("Tuesday of next week if that works?", SAT)).toContain('"Tuesday" = Tue, Dec 29');
    expect(dateNote("We could start Monday if that works", SAT)).toBe('; "Monday" = Mon, Dec 28');
    expect(dateNote("next week on Thursday", MON)).toContain('"Thursday" = Thu, Dec 17');
    expect(dateNote("Thursday next week", MON)).toContain('"Thursday" = Thu, Dec 17');
    expect(dateNote("Tuesday next week", "2026-12-08T20:00:00Z")).toContain('"Tuesday" = Tue, Dec 15');
    expect(dateNote("next Tuesday", SAT)).toBe('; "Tuesday" = Tue, Dec 29');
  });

  it("says nothing when a day could mean either week, is past, or has its date", () => {
    expect(dateNote("next Thursday", MON)).toBe("");
    expect(dateNote("Friday or next week", MON)).toBe('; "next week" = Mon, Dec 14 to Sun, Dec 20');
    expect(dateNote("the week after next week", MON)).toBe("");
    expect(dateNote("Tuesday last week", MON)).toBe("");
    expect(dateNote("Tuesday of the week after next", MON)).toBe("");
    expect(dateNote("Tue. Dec 15 or Thursday 17 December", MON)).toBe("");
    expect(dateNote("This week on Tuesday", SAT)).toBe("");
    expect(dateNote("Monday 2026-12-21", SAT)).toBe("");
    expect(dateNote("since Monday, and last Friday", SAT)).toBe("");
    expect(dateNote("Thursday, 12/17 or Tuesday the 15th or Fri Dec 11 or Tues 8th", MON)).toBe("");
    expect(dateNote("I sat in the sun with a friend", MON)).toBe("");
    expect(dateNote("Monday works", MON)).toBe("");
  });

  it("puts the dates in the brackets before the message", () => {
    const at = "2026-12-26T19:22:00Z";
    const text = transcript(
      { created_at: at, message: null, stage: "quoted", name: "A", raw: {} } as never,
      [{ id: "1", at, direction: "out", type: "text", source: "chris-cell", body: "Start next week?" }] as never,
      new Date("2026-12-27T00:00:00Z")
    );
    expect(text).toContain('11:22 AM; "next week" = Mon, Dec 28 to Sun, Jan 3] Chris (text): Start next week?');
  });
});

describe("an accepted job's day is work, not a visit (2026-12-26)", () => {
  const card = { action: "schedule" as const, next_step: "Site visit Tue, Dec 29 at 8:30am.", visit_at: null, evidence: null, suggest_stage: "booked" as const };
  it("renames a visit on a priced job the model calls booked", () => {
    const out = enforceWorkDay(card, { stage: "quoted", raw: {} } as never);
    expect(out).toMatchObject({ action: "schedule_job", next_step: "Work day Tue, Dec 29 at 8:30am." });
    expect(enforceWorkDay({ ...card, action: "visit_booked", visit_at: "2026-12-29T16:30:00.000Z" }, { stage: "quoted", raw: {} } as never).visit_at).toBeNull();
  });
  it("leaves real visits alone", () => {
    const visit = { ...card, suggest_stage: null };
    expect(enforceWorkDay(visit, { stage: "quoted", raw: {} } as never)).toBe(visit);
    // A visit is not a booked job, whatever ballpark was sent before it.
    expect(enforceWorkDay(card, { stage: "contacted" })).toEqual({ ...card, suggest_stage: null });
  });
  it("does not leave a set work day waiting on the customer", () => {
    const set = { ...card, action: "waiting" as const, next_step: "Work starts Tue Dec 29 around 8:30am." };
    expect(enforceWorkDay(set, { stage: "quoted" }).action).toBe("schedule_job");
    const asked = { ...set, next_step: "Waiting on the customer to confirm Tue Dec 29." };
    expect(enforceWorkDay(asked, { stage: "quoted" })).toBe(asked);
  });
  it("names an unpaid deposit beside the work day", () => {
    const set = { ...card, action: "schedule_job" as const, next_step: "Work starts Mon Dec 28 around 8:30am." };
    const inv = (balance: number, kind: string) => ({ stage: "quoted", raw: { invoices: [{ number: "1", date: "2026-12-26", total: 1000, balance, kind }] } });
    expect(enforceMoney(set, inv(1000, "deposit"))).toMatchObject({ action: "collect_payment", next_step: "$1,000 deposit not paid yet. Work starts Mon Dec 28 around 8:30am." });
    expect(enforceMoney(set, inv(0, "deposit"))).toBe(set);
    expect(enforceMoney(set, inv(0.01, "deposit"))).toBe(set);
    const off = inv(1000, "deposit");
    expect(enforceMoney(set, { ...off, raw: { ...off.raw, written_off: { invoices: ["1"] } } }).action).toBe("schedule_job");
  });
});

describe("a quote joined from two messages", () => {
  const now = new Date("2026-11-09T18:00:00Z");
  const text = "Chris: Thanks. Let's pencil in Friday at 3 o'clock, please.\nCustomer: Great. See you then!";
  const card = (evidence: string) => parseNext({ action: "visit_booked", next_step: "Visit Fri Nov 13 at 3pm.", visit_at: "2026-11-13T15:00", evidence, suggest_stage: null }, text, now);
  it("keeps the agreed time when that sentence is really there", () => {
    expect(card("Let's pencil in Friday at 3 o'clock, please. Great. See you then!")).toMatchObject({ action: "visit_booked", visit_at: "2026-11-13T23:00:00.000Z", evidence: "Let's pencil in Friday at 3 o'clock, please." });
  });
  it("does not move the visit to a weekday nobody wrote", () => {
    expect(card("Thursday works. Let's pencil in Friday at 3 o'clock, please.")).toMatchObject({ visit_at: "2026-11-13T23:00:00.000Z" });
  });
  it("still refuses a time nobody wrote", () => {
    expect(card("Friday at 2 o'clock works for me. See you then!")).toMatchObject({ action: "schedule", visit_at: null });
  });
});

describe("a visit time nobody wrote", () => {
  const now = new Date("2026-10-30T22:00:00Z");
  const read = (line: string) => parseNext({ action: "visit_booked", next_step: "Visit the walkway on Sat Oct 31 at 10am.", visit_at: "2026-10-31T10:00", evidence: null, suggest_stage: null }, `Today: Fri, Oct 30, 2026, 3:00 PM\n\n[Thu, Oct 1, 2026, 10:35 AM] Customer (email): ${line}`, now)?.next_step;
  it("never reaches the card", () => {
    for (const line of ["Here is my address. Thanks", "Address below. On Wed, Sep 30, 2026 at 10:18 PM Chris wrote:", "I am free after 4pm"]) expect(read(line), line).toBe("No visit time is set. Agree on a day and time.");
  });
  it("covers noon and 24-hour times", () => {
    const said = (line: string) => `[Thu, Oct 1, 2026, 10:35 AM] Customer (email): ${line}`;
    expect(unsaidTime("Visit Sat Oct 31 at noon.", said("Please come Saturday"))).toBe(true);
    expect(unsaidTime("Visit Sat Oct 31 at noon.", said("Saturday at 12 works"))).toBe(false);
    expect(unsaidTime("Can meet Sat Oct 31 at 4:30pm.", said("I can meet Saturday at 16:30"))).toBe(false);
  });
  it("is left alone when a message names a time", () => {
    for (const line of ["Saturday at 10am works", "Saturday at 10 works", "around ten is good", "10:30 or later", "between 10-2"]) expect(read(line), line).toBe("Visit the walkway on Sat Oct 31 at 10am.");
  });
});
