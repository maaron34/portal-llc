import { describe, expect, it } from "vitest";
import { calendarLine, fixWeekdayDates, parseNext } from "../lead-next";

// Wednesday Dec 9, 2026, 10am Seattle.
const NOW = new Date("2026-12-09T18:00:00Z");

describe("visit dates follow the weekday people wrote (Lance Hammer, Diane Smith, 2026-12-09)", () => {
  it("gives the model a calendar to copy from", () => {
    const line = calendarLine(NOW);
    expect(line).toContain("TODAY Wed, Dec 9");
    expect(line).toContain("Thu, Dec 10");
    expect(line).toContain("Fri, Dec 11");
  });

  it("corrects a weekday-date pair that does not match the calendar", () => {
    expect(fixWeekdayDates("Visit Fri Dec 12 at 5pm.", NOW)).toBe("Visit Fri Dec 11 at 5pm.");
    expect(fixWeekdayDates("Site visit Thursday Dec 12 around 11am.", NOW)).toBe("Site visit Thursday Dec 10 around 11am.");
    expect(fixWeekdayDates("Site visit Thursday Dec 9 around 11am.", NOW)).toBe("Site visit Thursday Dec 10 around 11am.");
  });

  it("leaves a correct pair alone", () => {
    expect(fixWeekdayDates("Visit Fri Dec 11 at 5pm.", NOW)).toBe("Visit Fri Dec 11 at 5pm.");
  });

  it("moves a saved visit to the weekday in the evidence", () => {
    const text = "Chris: Can I come Friday at 5 o'clock? Lance: Friday at 5 o'clock works";
    const out = parseNext(
      { action: "visit_booked", next_step: "Visit Fri Dec 12 at 5pm.", visit_at: "2026-12-12T17:00", evidence: "Friday at 5 o'clock", suggest_stage: null },
      text,
      NOW
    );
    expect(out?.visit_at).toBe("2026-12-12T01:00:00.000Z"); // Fri Dec 11, 5pm Seattle
    expect(out?.next_step).toBe("Visit Fri Dec 11 at 5pm.");
  });

  it("does not read 'friend' as Friday", () => {
    const text = "Tomorrow at 5pm works for my friend";
    const out = parseNext(
      { action: "visit_booked", next_step: "Visit Thu Dec 10 at 5pm.", visit_at: "2026-12-10T17:00", evidence: "Tomorrow at 5pm works for my friend", suggest_stage: null },
      text,
      NOW
    );
    expect(out?.visit_at).toBe("2026-12-11T01:00:00.000Z"); // Thu Dec 10, 5pm Seattle, unchanged
  });

  it("keeps the clock time across a daylight-saving change", () => {
    const now = new Date("2026-03-04T18:00:00Z"); // Wed Mar 4
    const out = parseNext(
      { action: "visit_booked", next_step: "Visit Sat Mar 8 at 5pm.", visit_at: "2026-03-07T17:00", evidence: "Sunday at 5pm", suggest_stage: null },
      "Sunday at 5pm",
      now
    );
    expect(out?.visit_at).toBe("2026-03-09T00:00:00.000Z"); // Sun Mar 8, 5pm PDT
  });

  it("reads January dates in late December as next year", () => {
    const now = new Date("2026-12-30T18:00:00Z");
    expect(fixWeekdayDates("Visit Fri Jan 2.", now)).toBe("Visit Fri Jan 1.");
  });
});
