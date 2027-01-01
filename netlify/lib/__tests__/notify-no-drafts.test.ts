import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import notify from "../../functions/notify-lead";

// A new lead: no reply is written for Chris, and the two useful bits stay.
const lead = (o: Record<string, unknown>) => ({ id: "11111111-1111-4111-8111-111111111111", created_at: "2027-01-01T18:00:00Z", name: null, email: null, phone: "+12065550100", address: null, message: null, channel: "voicemail", stage: "new", first_response_at: null, photos: [], gemini_notes: null, correspondence: [], raw: {}, ...o });
let calls: { url: string; method: string; body: string }[] = [];
const run = async (row: ReturnType<typeof lead>, job: unknown) => {
  calls = [];
  vi.stubGlobal("fetch", async (u: unknown, init?: { method?: string; body?: string }) => {
    const url = String(u);
    const body = String(init?.body ?? "");
    calls.push({ url, method: init?.method ?? "GET", body });
    if (url.includes("openrouter")) return Response.json({ choices: [{ message: { content: body.includes("name the job") ? JSON.stringify(job) : "{}" } }] });
    if (url.includes("resend")) return Response.json({ id: "sent" });
    if (url.includes(`id=eq.${row.id}`) && !init?.method) return Response.json([row]);
    if (url.includes("geocod") || url.includes("nominatim")) return Response.json([]);
    return Response.json([]);
  });
  await notify(new Request("https://buildwithportal.com/.netlify/functions/notify-lead", { method: "POST", headers: { "x-internal-auth": "k" }, body: JSON.stringify({ id: row.id, payload: { channel: row.channel, phone: row.phone, message: row.message } }) }));
  const models = calls.filter((c) => c.url.includes("openrouter"));
  return { models, writes: calls.filter((c) => c.url.includes("supabase") && c.method !== "GET").map((c) => c.body).join("\n"), mail: calls.find((c) => c.url.includes("resend"))?.body ?? "" };
};

describe("a new lead's email", () => {
  beforeEach(() => {
    for (const [k, v] of Object.entries({ SUPABASE_SECRET_KEY: "k", OPENROUTER_API_KEY: "k", RESEND_API_KEY: "k" })) vi.stubEnv(k, v);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  it("writes no reply, and still gets the job name and the caller's name", async () => {
    const { models, writes, mail } = await run(lead({ message: "Hi, this is Sam Lee. I need a new driveway poured." }), { topic: "Driveway pour", caller_name: "Sam Lee" });
    expect(models.some((c) => /draft/i.test(c.body))).toBe(false);
    expect(writes).not.toMatch(/draft_reply|draft_at|area_decline/);
    expect(writes).toContain('"draft_topic":"driveway pour"');
    expect(writes).toContain('"name":"Sam Lee"');
    expect(mail).toContain("driveway pour");
  });
  it("does not ask twice once the job is named", async () => {
    const { models, mail } = await run(lead({ message: "More details.", raw: { draft_topic: "retaining wall" } }), { topic: "other", caller_name: null });
    expect(models.some((c) => c.body.includes("name the job"))).toBe(false);
    expect(mail).toContain("retaining wall");
  });
  it("leaves a reply that is already stored alone", async () => {
    const { writes } = await run(lead({ message: "Driveway please.", raw: { draft_reply: "Old draft" } }), { topic: "driveway", caller_name: null });
    expect(writes).not.toContain("draft_reply");
  });
  it("sends the email when the job cannot be named", async () => {
    const { mail } = await run(lead({ message: "Driveway please." }), "not json");
    expect(mail).toContain("concrete project");
  });
});
