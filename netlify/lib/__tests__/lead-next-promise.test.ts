import { describe, expect, it } from "vitest";
import { PROMISE, enforceWaiting } from "../lead-next";

const read = { action: "estimate" as const, next_step: "Send the quote.", visit_at: null, evidence: null, suggest_stage: null };
const lead = (body: string) => [
  { id: "in", type: "email", direction: "in", at: "2026-11-30T17:12:00-08:00", body: "see you soon!" },
  { id: "out", type: "email", direction: "out", at: "2026-11-30T20:55:00-08:00", body },
];

describe("a promise in Chris's last message", () => {
  it("is not found in words that only contain 'well' or 'ill'", () => {
    for (const w of ["a French drain or dry well is unnecessary", "as well as the curb", "Well, the bid is $35,250.", "the slab will fill the gap"]) {
      expect(PROMISE.test(w), w).toBe(false);
    }
  });

  it("is found in real promises, with either apostrophe", () => {
    for (const w of ["I'll send the numbers tomorrow", "Ill send the quote tomorrow", "I’ll get you a price", "We'll follow up Monday", "I will send it tonight", "I'm going to measure again"]) {
      expect(PROMISE.test(w), w).toBe(true);
    }
  });

  it("turns a sent bid that mentions a dry well into waiting", () => {
    const out = enforceWaiting(read, lead("We determined that a French drain or dry well is unnecessary.\n\nOur bid for this total scope of work is $35,250.") as never, "Ebtissam Wahman / CJ Rhone");
    expect(out.action).toBe("waiting");
    expect(out.next_step).toContain("Waiting on Ebtissam");
  });

  it("keeps the action when Chris promised something", () => {
    const out = enforceWaiting(read, lead("Thanks for meeting today. I'll send the revised numbers tomorrow.") as never, "CJ Rhone");
    expect(out.action).toBe("estimate");
  });
});
