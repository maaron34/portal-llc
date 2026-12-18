import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import submitLead from "../../functions/submit-lead";

const calls: string[] = [];
beforeEach(() => {
  process.env.SUPABASE_SECRET_KEY = "x";
  calls.length = 0;
  vi.stubGlobal("fetch", async (url: string, init?: { method?: string }) => {
    calls.push(String(url));
    return new Response(JSON.stringify(init?.method === "POST" ? [{ id: "a1" }] : []), { status: 200 });
  });
});
afterEach(() => vi.unstubAllGlobals());

const post = (body: Record<string, unknown>) =>
  submitLead(new Request("https://buildwithportal.com/.netlify/functions/submit-lead", { method: "POST", body: JSON.stringify(body) }));

describe("mail from Chris's own addresses", () => {
  it("never creates a lead, whichever of his addresses sent it", async () => {
    for (const email of ["chrisfromportal@gmail.com", "JChrisHildebrand@gmail.com", "chris@buildwithportal.com"]) {
      calls.length = 0;
      const res = await post({ name: "Chris Hildebrand", email, message: "Hi Pat, what times are you available on Monday?\n\n> Pat Doe (206) 555-0100", channel: "email" });
      const d = (await res.json()) as { ok: boolean; skipped?: string; id?: string; upload_token?: string };
      expect(d).toEqual({ ok: true, skipped: "portal_self" });
      expect(calls).toHaveLength(0);
    }
  });
  it("leaves a website form from Chris's address alone, so his test still works", async () => {
    await post({ name: "Chris Hildebrand", email: "chrisfromportal@gmail.com", phone: "2065550100", message: "test" });
    expect(calls.some((u) => u.endsWith("/rest/v1/leads"))).toBe(true);
  });
  it("still creates a lead for a customer's email", async () => {
    const d = (await (await post({ name: "Pat Doe", email: "pat@example.com", message: "Driveway quote please", channel: "email" })).json()) as { ok: boolean; id?: string };
    expect(d.ok).toBe(true);
    expect(calls.some((u) => u.endsWith("/rest/v1/leads"))).toBe(true);
  });
});
