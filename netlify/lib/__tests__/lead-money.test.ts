import { describe, expect, it } from "vitest";
import { enforceMoney, moneyLine, moneyPrint } from "../lead-money";

const pay = (...amounts: number[]) => ({ total_paid: amounts.reduce((a, b) => a + b, 0), payments: amounts.map((amount, i) => ({ date: `2026-1${i}-01`, amount })) });
const inv = (number: string, total: number, balance: number) => ({ number, date: "2026-12-01", total, balance });
const card = (over: Record<string, unknown> = {}) => ({ action: "closed" as const, next_step: "Job complete and paid in full.", visit_at: null, evidence: null, suggest_stage: null, ...over }) as Parameters<typeof enforceMoney>[0];

describe("moneyPrint", () => {
  it("changes when a payment arrives and when a balance is paid", () => {
    const open = { invoices: [inv("102", 2300, 2300)] };
    const paid = { invoices: [inv("102", 2300, 0)] };
    const recorded = { ...paid, customer: pay(2300) };
    expect(new Set([moneyPrint(open), moneyPrint(paid), moneyPrint(recorded)]).size).toBe(3);
  });

  it("does not depend on order, and is empty with nothing from QuickBooks", () => {
    const a = inv("1", 10, 0), b = inv("2", 20, 0);
    expect(moneyPrint({ invoices: [a, b] })).toBe(moneyPrint({ invoices: [b, a] }));
    expect([moneyPrint({}), moneyPrint(null), moneyPrint({ invoices: "x", customer: null })]).toEqual(["", "", ""]);
  });
});

describe("enforceMoney", () => {
  it("does not close a job with half the price on record (found 2026-12-26)", () => {
    const lead = { stage: "deposit_paid", raw: { pandadoc_amount: 2000, customer: pay(1105.5), invoices: [inv("101", 1105.5, 0)] } };
    const c = enforceMoney(card(), lead);
    expect(c.action).toBe("schedule_job");
    expect(c.next_step).toBe("$1,105.50 received of $2,000 plus tax. Set the work date, or check for a missing payment.");
    expect(c.next_step.length).toBeLessThanOrEqual(100);
    expect(enforceMoney(card({ evidence: "the wall looks great", suggest_stage: "completed" }), lead).action).toBe("collect_payment");
    expect(enforceMoney(card({ evidence: "deposit is in the mail" }), lead).action).toBe("schedule_job");
    expect(enforceMoney(card(), { ...lead, stage: "completed" }).next_step).toBe("$1,105.50 received of $2,000 plus tax. Check for a missing payment.");
  });

  it("stops asking for money that is all in (found 2026-12-26)", () => {
    const c = enforceMoney(card({ action: "collect_payment", next_step: "Awaiting payment" }), { stage: "completed", raw: { pandadoc_amount: 2100, customer: pay(2300), invoices: [inv("102", 2300, 0)] } });
    expect([c.action, c.next_step]).toEqual(["closed", "Paid in full in QuickBooks ($2,300)."]);
  });

  it("keeps collecting a balance still owed, and never closes over one", () => {
    const lead = { stage: "deposit_paid", raw: { pandadoc_amount: 10000, customer: pay(5527.5, 7000), invoices: [inv("103", 9000, 2000.25)] } };
    const asks = card({ action: "collect_payment", next_step: "Follow up on final payment." });
    expect(enforceMoney(asks, lead)).toEqual(asks);
    expect(enforceMoney(card(), lead).next_step).toBe("$2,000.25 still owed in QuickBooks. Follow up on the invoice.");
  });

  it("does not close over an invoice nobody has paid", () => {
    expect(enforceMoney(card(), { stage: "booked", raw: { invoices: [inv("104", 2000, 2000)] } }).action).toBe("collect_payment");
  });

  it("ignores bills Chris wrote off and QuickBooks rounding", () => {
    const raw = { customer: pay(500, 500), invoices: [inv("1", 900, 900), inv("2", 500, 0.49)], written_off: { invoices: ["1"] } };
    expect(enforceMoney(card(), { stage: "deposit_paid", raw })).toEqual(card());
  });

  it("leaves a customer who said no, and leads QuickBooks knows nothing about", () => {
    const lost = card({ suggest_stage: "lost" });
    expect(enforceMoney(lost, { stage: "deposit_paid", raw: { pandadoc_amount: 2000, customer: pay(100) } })).toEqual(lost);
    expect(enforceMoney(card(), { stage: "contacted", raw: {} })).toEqual(card());
  });
});

describe("moneyLine", () => {
  it("says outright whether the job is paid in full", () => {
    expect(moneyLine({ pandadoc_amount: 2000, customer: pay(1105.5) })).toContain("NOT paid in full.");
    expect(moneyLine({ pandadoc_amount: 2000, customer: pay(1105.5, 1105.5) })).toMatch(/ Paid in full\.$/);
    expect(moneyLine({})).toBeNull();
  });
});
