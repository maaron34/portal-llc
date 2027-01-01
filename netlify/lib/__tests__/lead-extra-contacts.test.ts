import { afterEach, describe, expect, it, vi } from "vitest";
import submit from "../../functions/submit-lead";
import { findMatch, leadByExtraContact, type MatchRow } from "../lead-identity";

const contacts = [{ name: "Ana Lee", email: "ana@x.test", phone: "+12065550101" }, { name: "Bo Lee", email: "Bo@x.test", phone: "206-555-0102" }];
const row = (o: Partial<MatchRow>): MatchRow => ({ id: "a", name: "Ana / Bo Lee", phone: "+12065550101", email: "ana@x.test", channel: "website", stage: "contacted", created_at: "2026-11-01", raw: { merged_contacts: contacts }, ...o });

describe("a lead's other saved contacts", () => {
  it("match by email in any case, and by phone in any form", () => {
    const rows = [row({})] as { raw: { merged_contacts?: unknown } | null }[];
    expect(leadByExtraContact(rows, "", "bo@X.test")).toBe(rows[0]);
    expect(leadByExtraContact(rows, "(206) 555-0102", "")).toBe(rows[0]);
    expect(leadByExtraContact(rows, "", "zed@x.test")).toBeNull();
    expect(leadByExtraContact(rows, "", "")).toBeNull();
  });
  it("match nothing when two leads list the person, when junk, or when it is Portal", () => {
    const two = [row({}), row({ id: "b" })] as never[];
    expect(leadByExtraContact(two, "", "bo@x.test")).toBeNull();
    expect(leadByExtraContact([row({ raw: { junk: true, merged_contacts: contacts } })] as never[], "", "bo@x.test")).toBeNull();
    expect(leadByExtraContact([row({ raw: { merged_contacts: [{ email: "chris@buildwithportal.com", phone: "2064193880" }] } })] as never[], "2064193880", "chris@buildwithportal.com")).toBeNull();
  });
  it("join a split record on its own", () => {
    const split = row({ id: "z", name: "Bo Lee", phone: null, email: "bo@x.test", raw: {} });
    expect(findMatch(split, [row({})])).toMatchObject({ verdict: "sure", other: { id: "a" }, reason: "saved as another contact on this lead" });
    // Bo has a lead too: that one, not the older one that only lists Bo.
    expect(findMatch(split, [row({}), row({ id: "own", name: "B Lee", phone: null, email: "bo@x.test", created_at: "2026-12-01", raw: {} })])?.other.id).toBe("own");
    expect(findMatch({ ...split, name: "Cy Ott", email: "cy@x.test" }, [row({})])).toBeNull();
  });
});

describe("new mail from a saved contact", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  const send = async (email: string, owner: unknown[] = []) => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "k");
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (u: string, init?: { method?: string }) => {
      calls.push(`${init?.method ?? "GET"} ${u}`);
      if (u.includes("raw->merged_contacts=not.is.null")) return Response.json([{ ...row({}), address: null, message: "Wall" }]);
      if (decodeURIComponent(u).includes("dedupe_key.eq.")) return Response.json(owner);
      if (init?.method === "POST" && u.endsWith("/rest/v1/leads")) return Response.json([{ id: "new" }]);
      return Response.json({});
    });
    const res = await submit(new Request("https://buildwithportal.com/.netlify/functions/submit-lead", { method: "POST", body: JSON.stringify({ channel: "email", name: "Bo Lee", email, message: "See you at 10" }) }));
    return { body: await res.json(), calls };
  };
  it("goes on the lead that lists them", async () => {
    const { body, calls } = await send("bo@x.test");
    expect(body).toMatchObject({ id: "a", merged: true });
    expect(calls.some((c) => c.startsWith("POST") && c.endsWith("/rest/v1/leads"))).toBe(false);
  });
  it("goes to their own lead first when they have one, and a stranger still gets a new lead", async () => {
    expect((await send("bo@x.test", [{ id: "own", email: "Bo@x.test", dedupe_key: "+12065550199" }])).body).toMatchObject({ id: "new" });
    // A wildcard hit on somebody else's address is not their own lead.
    expect((await send("bo@x.test", [{ id: "other", email: "bob@x.test", dedupe_key: "bob@x.test" }])).body).toMatchObject({ id: "a", merged: true });
    expect((await send("zed@x.test")).body).toMatchObject({ id: "new" });
  });
});
