import { describe, expect, it } from "vitest";
import { requestPrint } from "../lead-next";
import { MAX_PER_RUN, MAX_TRIES, cardKey, staleLeads, type SweepRow } from "../next-sweep";

const NOW = Date.parse("2026-12-14T20:00:00Z");
const msg = (id: string, at: string, extra: Record<string, unknown> = {}) => ({ id, type: "email", direction: "in" as const, at, body: "x", ...extra });

function row(over: Partial<SweepRow> = {}): SweepRow {
  const message = over.message ?? "Fix my slope";
  return {
    id: "a",
    stage: "contacted",
    message,
    correspondence: [msg("m1", "2026-12-13T02:00:00Z"), msg("m2", "2026-12-13T18:58:40Z")],
    raw: { next: { based_on: { id: "m1", request: requestPrint(message) } } },
    ...over,
  };
}

describe("next-sweep picker", () => {
  it("picks a lead whose card is based on an older message (Tony, 2026-12-13)", () => {
    expect(staleLeads([row()], NOW).map((r) => r.id)).toEqual(["a"]);
  });

  it("leaves a lead whose card is current", () => {
    const r = row({ raw: { next: { based_on: { id: "m2", request: requestPrint("Fix my slope") } } } });
    expect(staleLeads([r], NOW)).toEqual([]);
  });

  it("picks a lead whose request text changed after the card (a merged form)", () => {
    const r = row({ message: "Fix my slope\n\n--- merged ---\nand the steps", raw: { next: { based_on: { id: "m2", request: requestPrint("Fix my slope") } } } });
    expect(staleLeads([r], NOW)).toHaveLength(1);
  });

  it("ignores Quo's automatic text-back as the newest message", () => {
    const r = row({
      correspondence: [msg("m2", "2026-12-13T18:58:40Z"), msg("auto", "2026-12-13T19:00:00Z", { direction: "out", source: "quo-auto" })],
      raw: { next: { based_on: { id: "m2", request: requestPrint("Fix my slope") } } },
    });
    expect(staleLeads([r], NOW)).toEqual([]);
  });

  it("waits 10 minutes for a message's own rebuild", () => {
    const r = row({ correspondence: [msg("m1", "2026-12-13T02:00:00Z"), msg("m2", "2026-12-14T19:55:00Z")] });
    expect(staleLeads([r], NOW)).toEqual([]);
  });

  it("picks a lead that has messages but no card", () => {
    expect(staleLeads([row({ raw: {} })], NOW)).toHaveLength(1);
  });

  it("skips a lead last heard from over 30 days ago", () => {
    expect(staleLeads([row({ correspondence: [msg("m1", "2026-07-08T23:00:00Z")], raw: {} })], NOW)).toEqual([]);
  });

  it("skips closed, junk and message-less leads", () => {
    expect(staleLeads([row({ stage: "completed" }), row({ stage: "lost" }), row({ raw: { junk: true } }), row({ correspondence: [] })], NOW)).toEqual([]);
  });

  it("gives up on one message after MAX_TRIES, and tries again when a newer one arrives", () => {
    const r = row();
    const key = cardKey(r);
    expect(staleLeads([{ ...r, raw: { ...r.raw, next_sweep: { for: key, tries: MAX_TRIES } } }], NOW)).toEqual([]);
    expect(staleLeads([{ ...r, raw: { ...r.raw, next_sweep: { for: key, tries: 1 } } }], NOW)[0].tries).toBe(1);
    expect(staleLeads([{ ...r, raw: { ...r.raw, next_sweep: { for: "old|key", tries: MAX_TRIES } } }], NOW)[0].tries).toBe(0);
  });

  it("caps a run at MAX_PER_RUN", () => {
    const many = Array.from({ length: MAX_PER_RUN + 5 }, (_, i) => row({ id: String(i) }));
    expect(staleLeads(many, NOW)).toHaveLength(MAX_PER_RUN);
  });
});
