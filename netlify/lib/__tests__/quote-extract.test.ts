import { describe, expect, it } from "vitest";
import { amountsIn, parseQuote, when } from "../quote-extract";

const THREE = "Our bid for the patio is $40,000. Second, a new driveway for $12,350. Finally, our bid for the walkway is $6,900.";

describe("a bid with several parts", () => {
  it("adds up separate pieces of work", () => {
    expect(parseQuote({ quoted: true, parts: [40000, 12350, 6900], low: null, high: null }, THREE)).toEqual({
      low: 59250, high: null, parts: [40000, 12350, 6900], quote: "",
      summary: "$59,250 for 3 parts ($40,000 + $12,350 + $6,900)",
    });
  });
  it("keeps the total Chris wrote, which may carry a discount", () => {
    const text = `${THREE} All three together: $57,000.`;
    expect(parseQuote({ quoted: true, parts: [40000, 12350, 6900], low: 57000 }, text)?.low).toBe(57000);
    // A total he did not write is the model's own sum, so it is not trusted.
    expect(parseQuote({ quoted: true, parts: [40000, 12350, 6900], low: 57000 }, THREE)?.low).toBe(59250);
  });
  it("refuses a part nobody wrote", () => {
    expect(parseQuote({ quoted: true, parts: [40000, 12300], low: null }, THREE)).toBeNull();
  });
  it("still shows a choice as a range", () => {
    expect(parseQuote({ quoted: true, parts: null, low: 7600, high: 13100 }, "Option 1: $13,100. Option 2: $7,600.")).toMatchObject({ low: 7600, high: 13100, summary: "$7,600-$13,100" });
  });
});

describe("a range with the thousands written once", () => {
  it("reads the low end in thousands", () => {
    for (const text of ["between $45 and $60,000", "between $45\nand $60,000", "$45-60k", "$45 to $60,000"])
      for (const low of [45, 45000]) expect(parseQuote({ quoted: true, low, high: 60000 }, text), text).toMatchObject({ low: 45000, high: 60000 });
  });
  it("leaves real small amounts alone", () => {
    expect(amountsIn("$500 to $1,000").has(500000)).toBe(false);
    expect(parseQuote({ quoted: true, low: 500, high: 1000 }, "$500 to $1,000")).toMatchObject({ low: 500, high: 1000 });
  });
});

it("orders messages by time, not by how the time is written", () => {
  expect(when("2026-12-16T18:00:00-06:00")).toBeGreaterThan(when("2026-12-16T23:00:00.000Z"));
  expect(when("")).toBe(0);
});
