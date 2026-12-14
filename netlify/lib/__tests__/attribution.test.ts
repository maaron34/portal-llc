import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attributionAnalytics, attributionPayload, captureAttribution } from "../../../src/lib/attribution";
import { classifyLeadSource } from "../../../src/lib/lead-source";
import { attributionFill, serverLeadSource } from "../lead-attribution";

// A tiny browser: one localStorage shared by every tab, one sessionStorage per tab.
class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.has(k) ? (this.m.get(k) as string) : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

const SITE = "https://buildwithportal.com";
const g = globalThis as unknown as Record<string, unknown>;
let local: MemStorage;

/** Load a page in a tab, as a full page load: capture runs, like App.tsx on mount. */
function load(url: string, referrer = "", session = new MemStorage()): MemStorage {
  const u = new URL(url, SITE);
  g.window = { location: { search: u.search, pathname: u.pathname, host: u.host } };
  g.document = { referrer };
  g.localStorage = local;
  g.sessionStorage = session;
  captureAttribution();
  return session;
}

/** Client-side navigation inside the same tab: no capture, only the path changes. */
function navigate(path: string) {
  const w = g.window as { location: { search: string; pathname: string; host: string } };
  w.location = { ...w.location, search: "", pathname: path };
}

beforeEach(() => {
  local = new MemStorage();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-13T18:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  for (const k of ["window", "document", "localStorage", "sessionStorage"]) delete g[k];
});

describe("capture on landing", () => {
  it("keeps a gclid through navigation and into a new tab", () => {
    load("/lp/repair/?gclid=TEST-GCLID-1&utm_source=google&utm_medium=cpc&utm_campaign=123", "https://www.google.com/");
    navigate("/contact");
    expect(attributionPayload()).toMatchObject({ gclid: "TEST-GCLID-1", utm_campaign: "123", lead_source: "Google Ads" });

    // The ad page opens the main site in a new tab: fresh sessionStorage, own-site referrer, no params.
    load("/contact", `${SITE}/lp/repair/`);
    const p = attributionPayload();
    expect(p.gclid).toBe("TEST-GCLID-1");
    expect(p.lead_source).toBe("Google Ads");
    expect(p.http_referrer).toBe("https://www.google.com/");
  });

  it("captures a gbraid-only click as Google Ads", () => {
    load("/lp/estimate/?gbraid=TEST-GBRAID");
    load("/contact", `${SITE}/lp/estimate/`);
    expect(attributionPayload()).toMatchObject({ gbraid: "TEST-GBRAID", lead_source: "Google Ads" });
  });

  it("captures a wbraid-only click as Google Ads", () => {
    load("/?wbraid=TEST-WBRAID");
    expect(attributionPayload()).toMatchObject({ wbraid: "TEST-WBRAID", lead_source: "Google Ads" });
  });

  it("captures a paid ChatGPT click with oppref", () => {
    load("/lp/repair/?utm_source=chatgpt&utm_medium=paid&oppref=TEST-OPPREF", "https://chatgpt.com/");
    load("/contact", `${SITE}/lp/repair/`);
    expect(attributionPayload()).toMatchObject({ oppref: "TEST-OPPREF", lead_source: "ChatGPT Ads" });
  });

  it("an own-site referrer is not a source", () => {
    load("/contact", `${SITE}/`);
    expect(attributionPayload().lead_source).toBe("Direct / Organic");
    expect(attributionPayload().http_referrer).toBe("direct");
  });
});

describe("90 days", () => {
  it("keeps an ad click for a return visit 89 days later", () => {
    load("/?gclid=TEST-GCLID-OLD");
    vi.setSystemTime(new Date("2027-03-12T18:00:00Z")); // +89 days
    load("/contact");
    expect(attributionPayload().gclid).toBe("TEST-GCLID-OLD");
  });

  it("drops an ad click after 90 days", () => {
    load("/?gclid=TEST-GCLID-OLD");
    vi.setSystemTime(new Date("2027-03-14T18:00:00Z")); // +91 days
    load("/contact");
    const p = attributionPayload();
    expect(p.gclid).toBeUndefined();
    expect(p.lead_source).toBe("Direct / Organic");
  });

  it("drops an organic first touch after 90 days", () => {
    load("/", "https://chatgpt.com/");
    vi.setSystemTime(new Date("2027-03-14T18:00:00Z"));
    load("/contact");
    expect(attributionPayload().lead_source).toBe("Direct / Organic");
  });
});

describe("90 days in an open tab", () => {
  it("the per-tab copy expires too", () => {
    const tab = load("/", "https://chatgpt.com/");
    local = new MemStorage(); // localStorage cleared, the tab stays open
    vi.setSystemTime(new Date("2027-03-14T18:00:00Z"));
    load("/contact", "", tab);
    expect(attributionPayload().lead_source).toBe("Direct / Organic");
  });
});

describe("which source wins", () => {
  it("an old organic visit never outranks a later ad click", () => {
    load("/", "https://www.google.com/");
    vi.setSystemTime(new Date("2026-12-20T18:00:00Z"));
    load("/lp/repair/?gclid=TEST-GCLID-2");
    expect(attributionPayload()).toMatchObject({ gclid: "TEST-GCLID-2", lead_source: "Google Ads" });
  });

  it("a later organic visit does not replace an ad click", () => {
    load("/lp/repair/?gclid=TEST-GCLID-3");
    load("/", "https://chatgpt.com/");
    expect(attributionPayload()).toMatchObject({ gclid: "TEST-GCLID-3", lead_source: "Google Ads" });
  });

  it("a newer ad click replaces an older one", () => {
    load("/?gclid=TEST-OLD");
    load("/?gclid=TEST-NEW");
    expect(attributionPayload().gclid).toBe("TEST-NEW");
  });

  it("the first organic touch is kept across return visits", () => {
    load("/", "https://chatgpt.com/");
    load("/", "https://www.reddit.com/r/Seattle");
    expect(attributionPayload().lead_source).toBe("ChatGPT organic");
  });

  it("moves an old organic entry out of the ad-click slot", () => {
    local.setItem("portal_ad_click", JSON.stringify({ utm_source: "chatgpt.com", referrer: "https://chatgpt.com/", captured_at: new Date().toISOString() }));
    load("/lp/repair/?gclid=TEST-GCLID-4");
    expect(attributionPayload().lead_source).toBe("Google Ads");
  });
});

describe("classification", () => {
  const cases: [Record<string, string>, string][] = [
    [{ gclid: "x" }, "Google Ads"],
    [{ gbraid: "x" }, "Google Ads"],
    [{ wbraid: "x" }, "Google Ads"],
    [{ utm_source: "google", utm_medium: "cpc", utm_campaign: "24403990490" }, "Google Ads"],
    [{ utm_medium: "cpc" }, "Google Ads"],
    [{ utm_source: "bing", utm_medium: "cpc" }, "bing / cpc"],
    [{ oppref: "x" }, "ChatGPT Ads"],
    [{ utm_source: "chatgpt", utm_medium: "paid" }, "ChatGPT Ads"],
    [{ utm_medium: "paid" }, "ChatGPT Ads"],
    [{ utm_source: "chatgpt.com" }, "ChatGPT organic"],
    [{ referrer: "https://chatgpt.com/" }, "ChatGPT organic"],
    [{ referrer: "https://www.google.com/" }, "Google organic"],
    [{ referrer: "https://www.reddit.com/r/Seattle" }, "Referral: www.reddit.com"],
    [{ utm_source: "ig", utm_medium: "social", fbclid: "x" }, "ig / social"],
    [{ fbclid: "x" }, "Meta (fbclid)"],
    [{ referrer: "direct" }, "Direct / Organic"],
    [{}, "Direct / Organic"],
  ];
  it.each(cases)("%o is %s", (fields, label) => {
    expect(classifyLeadSource(fields)).toBe(label);
  });

  it("the server re-classifies a website payload and leaves other channels alone", () => {
    expect(serverLeadSource({ lead_source: "Google Ads (gclid)", gclid: "x", http_referrer: "direct", landing_page: "/" })).toBe("Google Ads");
    expect(serverLeadSource({ lead_source: "quo", channel: "quo" })).toBe("quo");
    expect(serverLeadSource({ lead_source: "Signed contract (not captured as a lead)" })).toBe("Signed contract (not captured as a lead)");
  });

  it("heard_about is never read", () => {
    expect(serverLeadSource({ heard_about: "google-search", http_referrer: "direct", landing_page: "/contact" })).toBe("Direct / Organic");
  });
});

describe("PostHog properties", () => {
  it("carry the source and never personal details", () => {
    const props = attributionAnalytics({
      lead_source: "Google Ads",
      gclid: "TEST",
      http_referrer: "https://www.google.com/search?q=concrete",
      landing_page: "/lp/repair/?gclid=TEST",
      name: "TEST Person",
      email: "test@example.com",
      phone: "2065550100",
      address: "1 Test St",
    });
    expect(props).toEqual({ lead_source: "Google Ads", gclid: "TEST", referrer_host: "www.google.com", landing_path: "/lp/repair/" });
  });
});

describe("merged submissions", () => {
  const adPayload = { gclid: "TEST-GCLID", gbraid: "TEST-GB", utm_source: "google", utm_medium: "cpc", http_referrer: "https://www.google.com/", landing_page: "/lp/repair/?gclid=TEST-GCLID" };

  it("fills attribution on a lead that has none", () => {
    const fill = attributionFill({ lead_source: "quo", http_referrer: null, raw: {} }, adPayload);
    expect(fill?.columns).toMatchObject({ lead_source: "Google Ads", gclid: "TEST-GCLID", gbraid: "TEST-GB", utm_source: "google", landing_page: "/lp/repair/?gclid=TEST-GCLID" });
    expect(fill?.raw).not.toHaveProperty("gbraid");
    expect(fill?.raw.attribution_from).toMatch(/^merged website submission /);
  });

  it("treats a direct referrer as no source", () => {
    expect(attributionFill({ lead_source: "Direct / Organic", http_referrer: "direct", raw: {} }, adPayload)).not.toBeNull();
  });

  it("never overwrites existing attribution", () => {
    expect(attributionFill({ lead_source: "Google Ads", gclid: "OLD", raw: {} }, adPayload)).toBeNull();
    expect(attributionFill({ lead_source: "Google organic", http_referrer: "https://www.google.com/", raw: {} }, adPayload)).toBeNull();
    expect(attributionFill({ lead_source: "quo", raw: { oppref: "OLD" } }, adPayload)).toBeNull();
    expect(attributionFill({ lead_source: "quo", gbraid: "OLD", raw: {} }, adPayload)).toBeNull();
    expect(attributionFill({ lead_source: "quo", oppref: "OLD", raw: {} }, adPayload)).toBeNull();
  });

  it("keeps a source-only label", () => {
    expect(attributionFill({ lead_source: "Google organic", raw: {} }, adPayload)).toBeNull();
    expect(attributionFill({ lead_source: "google / cpc / patios", raw: {} }, adPayload)).toBeNull();
  });

  it("fills a QuickBooks or PandaDoc record", () => {
    expect(attributionFill({ lead_source: "Signed contract (not captured as a lead)", raw: {} }, adPayload)).not.toBeNull();
  });

  it("adds nothing when the new submission has no source", () => {
    expect(attributionFill({ lead_source: "quo", raw: {} }, { http_referrer: "direct", landing_page: "/contact" })).toBeNull();
  });
});
