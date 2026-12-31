import { afterEach, describe, expect, it, vi } from "vitest";
import { amountsIn, extractQuote, FAILED, latestQuote, parseQuote, when } from "../quote-extract";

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

describe("a later message about one piece of the bid", () => {
  afterEach(() => vi.unstubAllGlobals());
  const BID = { at: "2026-06-01T10:00:00Z", body: `${THREE} Steps would be an additional $900.`, prices: [...work, price("extra", 900)] };
  /** Each message carries the model's answer for it; `null` is a failed call. */
  const read = async (...messages: { at: string; body: string; prices: object[] | null }[]) => {
    process.env.OPENROUTER_API_KEY = "test";
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      const text = JSON.parse(init.body).messages[1].content;
      const m = messages.find((x) => x.body === text)!;
      return m.prices ? new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ prices: m.prices, quote: null }) } }] })) : new Response("", { status: 500 });
    });
    return latestQuote(messages.map((m, i) => ({ id: `m${i}`, at: m.at, type: "email", direction: "out", body: m.body })) as never);
  };
  const later = (body: string, prices: object[] | null, at = "2026-06-03T10:00:00Z") => ({ at, body, prices });

  it("keeps the full bid when Chris explains one price", async () => {
    const q = await read(BID, later("The $6,900 for the walkway covers the curb.", [price("work", 6900)]));
    expect(q).toMatchObject({ low: 59250, message_id: "m0", at: BID.at });
    expect(q).not.toHaveProperty("pieces");
  });
  it("keeps it when a separate fee is named beside that price", async () => {
    expect(await read(BID, later("The permit is $1,800. The $6,900 covers the curb.", [price("extra", 1800), price("work", 6900)]))).toMatchObject({ low: 59250 });
  });
  it("takes a smaller revised job, and does not go back from it", async () => {
    const smaller = later("Revised bid: remove the patio. Driveway $12,350 and walkway $5,000.", [price("work", 12350), price("work", 5000)], "2026-06-02T10:00:00Z");
    expect(await read(BID, smaller)).toMatchObject({ low: 17350 });
    expect(await read(BID, smaller, later("The $12,350 includes demo.", [price("work", 12350)]))).toMatchObject({ low: 17350 });
    expect(await read(BID, later("Without the patio: driveway $12,350, walkway $6,900.", [price("work", 12350), price("work", 6900)]))).toMatchObject({ low: 19250 });
  });
  it("takes a new breakdown, a new total, or a price the bid never had", async () => {
    expect(await read(BID, later("Patio $40,000, driveway $12,350, walkway $5,000.", [price("work", 40000), price("work", 12350), price("work", 5000)]))).toMatchObject({ low: 57350, message_id: "m1" });
    expect(await read(BID, later("I can do all of it for $50,000.", [price("total", 50000)]))).toMatchObject({ low: 50000 });
    expect(await read(BID, later("The fence would be $3,000.", [price("work", 3000)]))).toMatchObject({ low: 3000 });
  });
  it("does not bring back a bid a newer total replaced", async () => {
    const total = later("I can do all of it for $50,000.", [price("total", 50000)], "2026-06-02T10:00:00Z");
    expect(await read(BID, total, later("The $6,900 covers the curb.", [price("work", 6900)]))).not.toMatchObject({ low: 59250 });
  });
  it("does not bring back a breakdown Chris has revised", async () => {
    const revised = later("Revised: patio $38,000, driveway $11,000, walkway $5,000.", [price("work", 38000), price("work", 11000), price("work", 5000)], "2026-06-02T10:00:00Z");
    expect(await read(BID, revised, later("I can still do the walkway for $6,900.", [price("work", 6900)]))).toMatchObject({ low: 6900 });
    expect(await read(BID, revised, later("The $5,000 covers the curb.", [price("work", 5000)]))).toMatchObject({ low: 54000, message_id: "m1" });
  });
  it("keeps the full bid through two follow-up answers", async () => {
    const two = later("Driveway $12,350 and walkway $6,900 include demo.", [price("work", 12350), price("work", 6900)], "2026-06-02T10:00:00Z");
    expect(await read(BID, two, later("The $6,900 covers the curb.", [price("work", 6900)]))).toMatchObject({ low: 59250 });
  });
  it("takes a revised bid even when the older message cannot be read", async () => {
    const smaller = later("Revised bid: remove the patio. Driveway $12,350 and walkway $5,000.", [price("work", 12350), price("work", 5000)]);
    expect(await read({ ...BID, prices: null }, smaller)).toMatchObject({ low: 17350 });
  });
  it("reads a bounded number of messages", async () => {
    const again = Array.from({ length: 10 }, (_, i) => later(`Note ${i}: the $6,900 covers the curb.`, [price("work", 6900)], `2026-06-02T1${i}:00:00Z`));
    let calls = 0;
    const read10 = read(BID, ...again);
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", (...a: Parameters<typeof fetch>) => (calls++, real(...a)));
    await read10;
    expect(calls).toBeLessThanOrEqual(7);
  });
  it("finds the bid behind a run of ordinary messages", async () => {
    const chat = Array.from({ length: 8 }, (_, i) => later(`Photo ${i} received, thanks.`, [], `2026-06-02T1${i}:00:00Z`));
    expect(await read(BID, ...chat, later("The $6,900 for the walkway includes demo.", [price("work", 6900)]))).toMatchObject({ low: 59250 });
  });
  it("saves nothing when the older message cannot be read", async () => {
    expect(await read({ ...BID, prices: null }, later("The $6,900 covers the curb.", [price("work", 6900)]))).toBe(FAILED);
  });

  // BID is patio $40,000, driveway $12,350, walkway $6,900.
  it("swaps one part Chris priced again and keeps the others (2026-12-30)", async () => {
    const two = later("The smaller patio is $30,000 instead of $40,000. At full size, $34,000.", [price("choice", 30000), price("choice", 40000), price("choice", 34000)]);
    const q = await read(BID, two);
    expect(q).toMatchObject({ low: 49250, high: 53250, summary: "$49,250-$53,250", message_id: "m1" });
    expect(q).not.toHaveProperty("swap");
    expect(q).not.toHaveProperty("parts");
    expect(await read(BID, later("The patio would be $30,000 instead of $40,000.", [price("work", 30000)]))).toMatchObject({ low: 49250, high: null, parts: [30000, 12350, 6900] });
    expect(await read(BID, later("The patio is $30,000, down from the original $40,000.", [price("work", 30000), price("work", 40000)]))).toMatchObject({ low: 49250, high: null });
  });
  it("then answers a question about another part from the swapped bid", async () => {
    const swap = later("The patio would be $30,000 instead of $40,000.", [price("work", 30000)], "2026-06-02T10:00:00Z");
    expect(await read(BID, swap, later("The $6,900 covers the curb.", [price("work", 6900)]))).toMatchObject({ low: 49250, message_id: "m1" });
  });
  it("does not swap when the job got smaller, has a new total, or the old price is not one part", async () => {
    expect(await read(BID, later("If we only do the patio, $30,000 instead of $40,000.", [price("work", 30000)]))).toMatchObject({ low: 30000 });
    expect(await read(BID, later("Patio $30,000 instead of $40,000, so $49,000 in all.", [price("work", 30000), price("total", 49000)]))).toMatchObject({ low: 49000 });
    expect(await read(BID, later("All of it for $55,000 instead of $59,250.", [price("work", 55000)]))).toMatchObject({ low: 55000 });
    expect(await read(BID, later("Patio $30,000 instead of $40,000. Driveway $12,350.", [price("work", 30000), price("work", 12350)]))).toMatchObject({ low: 42350 });
  });
  it("does not add a part's old price when two parts are priced again", async () => {
    expect(await read(BID, later("Patio $30,000 instead of $40,000. Driveway now $10,000.", [price("work", 30000), price("work", 10000)]))).toMatchObject({ low: 40000 });
  });
  it("keeps another part that costs what the replaced one did", async () => {
    expect(await read(BID, later("The patio is $30,000 instead of $40,000. The driveway is $40,000.", [price("work", 30000), price("work", 40000)]))).toMatchObject({ low: 70000 });
  });
  it("swaps to a price another part already has", async () => {
    expect(await read(BID, later("The patio is $12,350 instead of $40,000.", [price("work", 12350)]))).toMatchObject({ low: 31600 });
  });
  it("reads a swap written with a K", async () => {
    expect(await read(BID, later("Patio 30k instead of 40k.", [price("work", 30000)]))).toMatchObject({ low: 49250 });
  });
  it("saves nothing when the bid it changes cannot be read", async () => {
    expect(await read({ ...BID, prices: null }, later("Patio $30,000 instead of $40,000.", [price("work", 30000)]))).toBe(FAILED);
  });
  it("shows the new price, not the replaced one, on a one-price job", async () => {
    const one = { at: "2026-06-01T10:00:00Z", body: "Our bid is $9,000.", prices: [price("work", 9000)] };
    expect(await read(one, later("I can do $8,000 instead of $9,000.", [price("choice", 8000), price("choice", 9000)]))).toMatchObject({ low: 8000, high: null });
  });
});
