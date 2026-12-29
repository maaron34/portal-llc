import { describe, expect, it } from "vitest";
import { enforceMoney, moneyLine, moneyPrint, workByInvoice } from "../lead-money";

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
    expect(c.next_step).toBe("$1,105.50 deposit received. Set the work date.");
    expect(c.next_step.length).toBeLessThanOrEqual(100);
    expect(enforceMoney(card({ evidence: "the wall looks great", suggest_stage: "completed" }), lead).action).toBe("collect_payment");
    expect(enforceMoney(card({ evidence: "deposit is in the mail" }), lead).action).toBe("schedule_job");
    expect(enforceMoney(card(), { ...lead, stage: "completed" }).next_step).toBe("$1,105.50 received of $2,000 plus tax. Check for a missing payment.");
  });

  it("reads one part payment as the deposit, and several as money so far", () => {
    const raw = { pandadoc_amount: 20000, customer: pay(5000, 6055), invoices: [inv("107", 11055, 0)] };
    expect(enforceMoney(card(), { stage: "deposit_paid", raw }).next_step).toBe("$11,055 received so far. Set the work date.");
    const c = enforceMoney(card(), { stage: "completed", raw });
    expect([c.action, c.next_step]).toEqual(["collect_payment", "$11,055 received of $20,000 plus tax. Check for a missing payment."]);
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

  it("never asks for an amount QuickBooks does not show (found 2026-12-26)", () => {
    const half = { stage: "deposit_paid", raw: { pandadoc_amount: 2000, customer: pay(1105.5), invoices: [inv("101", 1105.5, 0)] } };
    const wrong = card({ action: "collect_payment", next_step: "Owes $894.50 balance. Invoice #101 sent; follow up." });
    expect(enforceMoney(wrong, half).next_step).toBe("$1,105.50 deposit received. Set the work date.");
    const open = { stage: "deposit_paid", raw: { pandadoc_amount: 2000, customer: pay(1105.5), invoices: [inv("105", 1105.5, 1105.5)] } };
    expect(enforceMoney(wrong, open).next_step).toBe("$1,105.50 still owed in QuickBooks. Follow up on the invoice.");
    const right = card({ action: "collect_payment", next_step: "Invoice #105 for $1,105.50 is due. Ask about the check." });
    expect(enforceMoney(right, open)).toEqual(right);
    const off = { stage: "deposit_paid", raw: { ...open.raw, invoices: [...open.raw.invoices, inv("99", 900, 900)], written_off: { invoices: ["99"] } } };
    for (const line of ["Collect $900 on #99.", "Collect 900 dollars."]) expect(enforceMoney(card({ action: "collect_payment", next_step: line }), off).next_step).toContain("$1,105.50 still owed");
  });

  it("does not ask for a balance when nothing is owed and no price is on file", () => {
    const asks = card({ action: "collect_payment", next_step: "Collect the balance." });
    const raw = { customer: pay(900), invoices: [inv("106", 900, 0)] };
    expect(enforceMoney(asks, { stage: "deposit_paid", raw }).next_step).toBe("$900 received. Nothing owed in QuickBooks. If the work is done, send the final invoice.");
    expect(enforceMoney(asks, { stage: "completed", raw }).action).toBe("closed");
  });

  it("keeps a completed job's card to its money unless someone wrote recently (found 2026-12-26)", () => {
    const now = new Date("2026-12-26T17:00:00Z");
    const old = card({ action: "reply", next_step: "Confirm whether the Nov 9 start date happened." });
    const lead = (at: string) => ({ stage: "completed", raw: { pandadoc_amount: 2000, customer: pay(1105.5), invoices: [inv("101", 1105.5, 0)] }, correspondence: [{ at, direction: "in" as const }] });
    expect(enforceMoney(old, lead("2026-11-19T17:00:00Z"), now).next_step).toBe("$1,105.50 received of $2,000 plus tax. Check for a missing payment.");
    expect(enforceMoney(old, lead("2026-12-24T17:00:00Z"), now)).toEqual(old);
    const auto = { at: "2026-12-24T17:00:00Z", direction: "out" as const, source: "quo-auto" };
    expect(enforceMoney(old, { ...lead("2026-11-19T17:00:00Z"), correspondence: [auto] }, now).action).toBe("collect_payment");
    expect(enforceMoney(old, { ...lead("2026-11-19T17:00:00Z"), stage: "deposit_paid" }, now)).toEqual(old);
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

describe("Chris's invoice labels", () => {
  const bill = (number: string, date: string, kind: string | null, total = 1105.5, balance = 0) => ({ number, date, total, balance, kind });
  const D = (n: string, date: string) => bill(n, date, "deposit");
  const F = (n: string, date: string) => bill(n, date, "final");

  it("reads where the work stands from the newest label", () => {
    const work = (...invoices: unknown[]) => workByInvoice({ invoices });
    expect(work(D("1", "2026-08-01"))).toBe("ahead");
    expect(work(F("2", "2026-10-01"), D("1", "2026-08-01"))).toBe("finished");
    expect(work(F("2", "2026-10-01"))).toBe("finished");
    // A second job started after the first one was finished.
    expect(work(D("1", "2026-03-01"), F("2", "2026-05-01"), D("3", "2026-10-01"))).toBe("ahead");
    // Two jobs under way, one finished.
    expect(work(D("1", "2026-06-01"), D("2", "2026-06-01"), F("3", "2026-06-20"))).toBeNull();
    // The bill after the deposit has no label: it may be the final one.
    expect(work(D("1", "2026-08-01"), bill("2", "2026-10-01", null))).toBeNull();
    expect(work(bill("1", "2026-08-01", null))).toBeNull();
    // An old finished job does not close one of two newer ones, or a newer bill with no label.
    expect(work(F("0", "2026-01-01"), D("1", "2026-02-01"), D("2", "2026-02-02"), F("3", "2026-03-01"))).toBeNull();
    expect(work(F("1", "2026-06-01"), bill("2", "2026-12-01", null))).toBeNull();
    expect(workByInvoice({})).toBeNull();
  });

  it("lets Chris's own call in the CRM beat the label", () => {
    expect(workByInvoice({ invoices: [F("2", "2026-10-01")], bill_kind: { "2": "deposit" } })).toBe("ahead");
  });

  it("closes a finished job whose deposit was booked under another name", () => {
    const lead = { stage: "deposit_paid", raw: { pandadoc_amount: 2000, customer: pay(1105.5), invoices: [F("2", "2026-10-01")] } };
    const c = enforceMoney(card({ action: "schedule_job", next_step: "Set the work date." }), lead);
    expect([c.action, c.next_step]).toEqual(["closed", "Final invoice paid in QuickBooks ($1,105.50)."]);
    expect(moneyLine(lead.raw)).toMatch(/work is finished\. Final invoice paid\.$/);
  });

  it("does not call a deposit paid in two parts, or after an earlier job, paid in full", () => {
    const split = { stage: "deposit_paid", raw: { customer: pay(400, 705.5), invoices: [D("1", "2026-10-01")] } };
    expect(enforceMoney(card(), split).next_step).toBe("$1,105.50 deposit received. Set the work date.");
    const second = { stage: "deposit_paid", raw: { pandadoc_amount: 2000, customer: pay(3000, 1105.5), invoices: [bill("0", "2026-01-01", "final", 3000), D("1", "2026-10-01")] } };
    expect(enforceMoney(card(), second).next_step).toBe("$1,105.50 deposit received. Set the work date.");
    expect(moneyLine(second.raw)).toContain("NOT paid in full.");
  });

  it("never says a written-off final invoice was paid", () => {
    const raw = { pandadoc_amount: 2000, customer: pay(1105.5), invoices: [D("1", "2026-08-01"), bill("2", "2026-10-01", "final", 1105.5, 1105.5)], written_off: { invoices: ["2"] } };
    expect(enforceMoney(card({ action: "schedule_job", next_step: "Set the date." }), { stage: "deposit_paid", raw }).next_step).toBe("Nothing more owed in QuickBooks ($1,105.50).");
  });

  it("collects an unpaid final invoice, and rebuilds the card when a label appears", () => {
    const raw = { customer: pay(1105.5), invoices: [D("1", "2026-08-01"), bill("2", "2026-10-01", "final", 1105.5, 1105.5)] };
    expect(enforceMoney(card(), { stage: "deposit_paid", raw }).next_step).toBe("$1,105.50 still owed in QuickBooks. Follow up on the invoice.");
    expect(moneyPrint({ invoices: [D("1", "2026-08-01")] })).not.toBe(moneyPrint({ invoices: [D("1", "2026-11-01")] }));
    expect(moneyPrint({ invoices: [bill("1", "2026-08-01", null)] })).not.toBe(moneyPrint({ invoices: [D("1", "2026-08-01")] }));
  });
});

describe("moneyLine", () => {
  it("says outright whether the job is paid in full", () => {
    expect(moneyLine({ pandadoc_amount: 2000, customer: pay(1105.5) })).toContain("NOT paid in full.");
    expect(moneyLine({ pandadoc_amount: 2000, customer: pay(1105.5, 1105.5) })).toMatch(/ Paid in full\.$/);
    expect(moneyLine({})).toBeNull();
  });
});

it("keeps a visit still ahead on a finished job, however long ago it was agreed", () => {
  const raw = { customer: pay(4000, 4000), invoices: [{ ...inv("1", 4000, 0), kind: "final" }] };
  const lead = { stage: "completed", raw, correspondence: [{ at: "2026-12-01T12:00:00Z", direction: "in" as const }] };
  const visit = card({ action: "visit_booked", next_step: "Visit Wed Dec 23.", visit_at: "2026-12-23T20:00:00Z" });
  expect(enforceMoney(visit, lead, new Date("2026-12-20T12:00:00Z")).action).toBe("visit_booked");
  expect(enforceMoney(visit, lead, new Date("2026-12-26T12:00:00Z")).action).toBe("closed");
});
