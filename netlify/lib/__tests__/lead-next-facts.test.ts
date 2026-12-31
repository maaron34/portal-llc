import { afterEach, describe, expect, it, vi } from "vitest";
import { enforceNoRecord } from "../lead-money";
import { datedWords, enforceSentPrice, markPassed, readNext, transcript } from "../lead-next";
import { isPartnerToCustomer } from "../portal-self";

const DEC30 = new Date("2026-12-30T20:00:00Z");
const msg = (over: Record<string, unknown>) => ({ id: "m1", at: "2026-12-17T16:00:00Z", direction: "out", type: "text", source: "chris-cell", body: "hello", ...over }) as never;

describe("no payment on record (2026-12-30)", () => {
  const card = (over = {}) => ({ action: "closed" as const, next_step: "Job complete and paid in full.", visit_at: null, evidence: null, suggest_stage: "completed" as const, ...over }) as Parameters<typeof enforceNoRecord>[0];
  it("refuses paid in full with nothing in QuickBooks", () => {
    expect(enforceNoRecord(card(), { stage: "quoted", raw: { pandadoc_amount: 7000, pandadoc_status: "quoted" } })).toMatchObject({ action: "waiting", next_step: "$7,000 agreement not signed. No payment on record.", suggest_stage: null });
    expect(enforceNoRecord(card(), { stage: "contacted", raw: {} }).next_step).toBe("No payment on record.");
    expect(enforceNoRecord(card({ next_step: "The job is finished." }), { stage: "signed", raw: {} }).action).toBe("schedule_job");
  });
  it("keeps finished work that a message shows, without the payment", () => {
    expect(enforceNoRecord(card({ evidence: "The work looks good!" }), { stage: "quoted", raw: {} })).toMatchObject({ action: "collect_payment", suggest_stage: "completed", next_step: "The work looks finished. No payment in QuickBooks yet." });
  });
  it("leaves Chris's own stage, a no, a QuickBooks record and other cards alone", () => {
    for (const [c, lead] of [
      [card(), { stage: "completed", raw: {} }],
      [card({ suggest_stage: "lost" }), { stage: "quoted", raw: {} }],
      [card(), { stage: "signed", raw: { invoices: [{ number: "1", total: 10, balance: 0, date: "2026-12-01" }] } }],
      [card({ next_step: "Customer hired someone else.", suggest_stage: null }), { stage: "quoted", raw: {} }],
      [card({ action: "collect_payment", next_step: "Not paid in full. Follow up on payment.", suggest_stage: null }), { stage: "signed", raw: {} }],
      [card({ action: "waiting", next_step: "Work done in Nov. Wants edge sanding.", suggest_stage: null }), { stage: "signed", raw: {} }],
    ] as const) expect(enforceNoRecord(c, lead as never)).toEqual(c);
  });
});

describe("an opened agreement is not a signed one (2026-12-30)", () => {
  const read = (stage: string, pandadoc_status: string) => transcript({ created_at: "2026-11-01T00:00:00Z", message: null, stage, name: "Sam", raw: { pandadoc_amount: 7000, pandadoc_status } } as never, [], DEC30);
  it("tells the reader which it is", () => {
    expect(read("quoted", "quoted")).toContain("Agreement price, NOT signed yet, only opened (PandaDoc, before tax): $7,000");
    expect(read("signed", "signed")).toContain("Signed contract price (PandaDoc, before tax): $7,000");
    expect(read("deposit_paid", "quoted")).toContain("Signed contract price");
  });
});

describe("an opened agreement already has the price (2026-12-30)", () => {
  const card = { action: "estimate" as const, next_step: "Visited Nov 3. Send price.", visit_at: null, evidence: null, suggest_stage: null };
  const lead = { stage: "quoted", raw: { pandadoc_amount: 7000, pandadoc_status: "quoted" } } as never;
  const opened = msg({ id: "pd", at: "2026-11-04T00:45:00Z", direction: "in", type: "note", source: "pandadoc", body: "Opened the Portal Services Agreement (PandaDoc)" });
  it("waits on the signature instead of asking for a price", () => {
    expect(enforceSentPrice(card, lead, [opened])).toMatchObject({ action: "waiting", next_step: "Opened the $7,000 agreement but has not signed." });
  });
  it("still asks for a price after a newer message, once signed, or with no agreement", () => {
    expect(enforceSentPrice(card, lead, [opened, msg({ direction: "in", body: "Can you price the walkway too?" })])).toEqual(card);
    expect(enforceSentPrice(card, { stage: "signed", raw: { pandadoc_amount: 7000, pandadoc_status: "signed" } } as never, [opened])).toEqual(card);
    expect(enforceSentPrice(card, { stage: "quoted", raw: {} } as never, [opened])).toEqual(card);
  });
});

describe("today and tomorrow become dates (2026-12-30)", () => {
  it("keeps the date written beside the word", () => {
    expect(datedWords("Call at noon today (Thu Dec 17) about stairs.", [], DEC30)).toBe("Call at noon Thu Dec 17 about stairs.");
    expect(datedWords("Confirm visit tomorrow (Wed Dec 30) to check it.", [], DEC30)).toBe("Confirm visit Wed Dec 30 to check it.");
    expect(datedWords("Visit Wed Dec 30 (today) at 9am.", [], DEC30)).toBe("Visit Wed Dec 30 at 9am.");
  });
  it("counts a bare word from the message that used it, else from today", () => {
    expect(datedWords("Call at noon today.", [msg({ body: "I'll call you at noon today" })], DEC30)).toBe("Call at noon Thu Dec 17.");
    expect(datedWords("Visit today at 9am.", [msg({ at: "2026-12-29T20:00:00Z", body: "See you tomorrow at 9" })], DEC30)).toBe("Visit Wed Dec 30 at 9am.");
    expect(datedWords("Send the bid today.", [], DEC30)).toBe("Send the bid Wed Dec 30.");
  });
});

describe("a passed date says so (2026-12-30)", () => {
  const passed = (s: string, a: Parameters<typeof markPassed>[1] = "schedule") => markPassed(s, a, DEC30).startsWith("Date passed: ");
  it("marks calls, visits and work days behind us", () => {
    expect(markPassed("Call at noon Thu Dec 17 about stairs.", "call_back", DEC30)).toBe("Date passed: Call at noon Thu Dec 17 about stairs.");
    expect(passed("Offered Oct 5-7 times. Confirm a day.")).toBe(true);
    expect(passed("Call on Dec 17th.", "call_back")).toBe(true);
    expect(passed("Offered Dec 29th or 31st.")).toBe(false);
    expect(datedWords("Call today (Thu Dec 17th).", [], DEC30)).toBe("Call Thu Dec 17th.");
    expect(passed("Confirm work start for Dec 4.", "schedule_job")).toBe(true);
    expect(passed("Confirm work start for Dec 4 or reschedule after office reopens Jan 2.", "schedule_job")).toBe(true);
    expect(passed("Work starts after Jan 2.", "schedule_job")).toBe(false);
    expect(passed("Call before Dec 17.", "call_back")).toBe(true);
  });
  it("leaves days ahead, history, other actions and lines that already say it", () => {
    expect(passed("Work starts Mon Jan 11.", "schedule_job")).toBe(false);
    expect(passed("Visit Wed Dec 30 at 5pm.")).toBe(false);
    expect(passed("Offered Dec 29 or 31.")).toBe(false);
    expect(passed("Work starts the week of Dec 28.", "schedule_job")).toBe(false);
    expect(passed("Deposit received Dec 3. Set the work date.", "schedule_job")).toBe(false);
    expect(passed("Visit was set for Nov 10 and has passed.")).toBe(false);
    expect(passed("Quote sent Dec 3.", "waiting")).toBe(false);
  });
});

describe("a partner's emails to customers (2026-12-30)", () => {
  const to = (body: string) => isPartnerToCustomer(body, "pat@engineer.test", "Pat Lee");
  it("knows them by the greeting or the thread", () => {
    expect(to("Good Morning Ms. Rivera,\nI can visit next week.")).toBe(true);
    expect(to("Sam,\nThe week of Jan 4 works.")).toBe(true);
    expect(to("Monday?\n\nOn Mon, Oct 12, 2026 at 1:09 PM sam rivera <sam@home.test>\nwrote:\n\n> Hey Pat,")).toBe(true);
    expect(to("Looks good.\n\nOn Tue, Oct 20, 2026 at 9:19 AM Chris Hildebrand <chris@buildwithportal.com>\nwrote:\n\n> Pat - please review\n>\n> Hi Sam,\n> the bid")).toBe(true);
  });
  it("keeps the partner's own business with Chris", () => {
    expect(to("Hi Chris,\nCan you pour my own garage slab?")).toBe(false);
    expect(to("Friday works.\n\nOn Tue, Oct 20, 2026 at 9:19 AM Chris Hildebrand <chris@buildwithportal.com>\nwrote:\n\n> Hi Pat,\n> When can I come by?")).toBe(false);
    expect(to("Good morning,\nPlease send my invoice.")).toBe(false);
  });
});

describe("the card as saved", () => {
  afterEach(() => (vi.unstubAllGlobals(), vi.unstubAllEnvs()));
  const lead = { created_at: "2026-12-01T00:00:00Z", message: null, stage: "contacted", name: "Sam", email: "sam@home.test", raw: {}, correspondence: [msg({ body: "I'll call you at noon today" })] };
  it("applies the date rules and stays tied to the newest message", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "x");
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ action: "call_back", next_step: "Call Sam at noon today.", visit_at: null, evidence: null, suggest_stage: null }) } }] })));
    expect(await readNext(lead as never, { now: DEC30 })).toMatchObject({ action: "call_back", next_step: "Date passed: Call Sam at noon Thu Dec 17.", based_on: { id: "m1" } });
  });
});
