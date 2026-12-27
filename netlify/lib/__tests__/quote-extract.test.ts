import { describe, expect, it } from "vitest";
import { amountsIn, extractQuote, parseQuote, when } from "../quote-extract";

const THREE = "Our bid for the patio is $40,000. Second, a new driveway for $12,350. Finally, our bid for the walkway is $6,900.";
const price = (kind: string, amount: number, to: number | null = null) => ({ kind, amount, to });
const work = [price("work", 40000), price("work", 12350), price("work", 6900)];

describe("a bid with several parts", () => {
  it("adds up separate pieces of work", () => {
    expect(parseQuote({ prices: work, quote: "Our bid for the patio is $40,000." }, THREE)).toEqual({
      low: 59250, high: null, parts: [40000, 12350, 6900], quote: "",
      summary: "$59,250 for 3 parts ($40,000 + $12,350 + $6,900)",
    });
  });
  it("keeps the total Chris wrote, which may carry a discount", () => {
    expect(parseQuote({ prices: [...work, price("total", 57000)] }, `${THREE} All together: $57,000.`)?.low).toBe(57000);
    // A total he did not write is the model's own, so ours is used.
    expect(parseQuote({ prices: [...work, price("total", 57000)] }, THREE)?.low).toBe(59250);
  });
  it("leaves an optional extra out of the total", () => {
    const text = `${THREE} A front step would be an additional $1000.`;
    expect(parseQuote({ prices: [...work, price("extra", 1000)] }, text)?.low).toBe(59250);
    expect(parseQuote({ prices: [price("extra", 1000)] }, text)).toBeNull();
  });
  it("refuses a part nobody wrote", () => {
    expect(parseQuote({ prices: [price("work", 40000), price("work", 12300)] }, THREE)).toBeNull();
  });
});

describe("a choice", () => {
  it("shows as cheapest to dearest", () => {
    const text = "Option 1: $13,100. Option 2: $7,600.";
    expect(parseQuote({ prices: [price("choice", 13100), price("choice", 7600)] }, text)).toMatchObject({ low: 7600, high: 13100, summary: "$7,600-$13,100" });
  });
  it("is never added up, even when only one price is marked as one", () => {
    const text = "The lower section is $4000. If we did both, the total would be $6500.";
    for (const kind of ["work", "choice"]) expect(parseQuote({ prices: [price(kind, 4000), price("choice", 6500)] }, text)).toMatchObject({ low: 4000, high: 6500 });
  });
});

describe("a choice beside the job's own price", () => {
  it("counts the whole job as the dearest choice", () => {
    const text = "All 30 stairs is $19,000. Only the top ones: $15,500. Only the lower ones: $11,500.";
    expect(parseQuote({ prices: [price("work", 19000), price("choice", 15500), price("choice", 11500)] }, text)).toMatchObject({ low: 11500, high: 19000 });
  });
  it("ignores a separate small job next to real choices", () => {
    const text = "Plain finish $8,400, sand finish $10,000. Raising the old stairs: $3,500.";
    expect(parseQuote({ prices: [price("choice", 8400), price("choice", 10000), price("work", 3500)] }, text)).toMatchObject({ low: 8400, high: 10000 });
  });
  it("ignores one lower figure: an add-on, or a price he turned down", () => {
    const text = "I can't get to $30,000, but the total would be $34,000.";
    expect(parseQuote({ prices: [price("choice", 30000), price("total", 34000)] }, text)).toMatchObject({ low: 34000, high: null });
  });
});

it("does not ask about a message with no dollar figure", async () => {
  process.env.OPENROUTER_API_KEY = "test";
  expect(await extractQuote("Could you do 1030 or 1045? 8155 1st Ave S, (206) 555-0100")).toBeNull();
});

describe("a range", () => {
  it("reads both ends, also with the thousands written once", () => {
    expect(parseQuote({ prices: [price("work", 8000, 12000)] }, "in the $8,000-$12,000 range")).toMatchObject({ low: 8000, high: 12000 });
    for (const text of ["between $45 and $60,000", "between $45\nand $60,000", "$45-60k", "$45 to $60,000"])
      for (const low of [45, 45000]) expect(parseQuote({ prices: [price("work", low, 60000)] }, text), text).toMatchObject({ low: 45000, high: 60000 });
  });
  it("leaves real small amounts alone", () => {
    expect(amountsIn("$500 to $1,000").has(500000)).toBe(false);
    expect(parseQuote({ prices: [price("work", 500, 1000)] }, "$500 to $1,000")).toMatchObject({ low: 500, high: 1000 });
  });
});

it("reads no price as no quote", () => {
  expect(parseQuote({ prices: [] }, "Thanks!")).toBeNull();
});

it("orders messages by time, not by how the time is written", () => {
  expect(when("2026-12-16T18:00:00-06:00")).toBeGreaterThan(when("2026-12-16T23:00:00.000Z"));
  expect(when("")).toBe(0);
});
