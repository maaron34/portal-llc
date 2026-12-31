import { describe, expect, it, vi } from "vitest";

vi.mock("./analytics", () => ({ readFlag: () => () => {} }));

import { planVisit } from "./page-test";

const PAGES = ["driveways", "patios", "stairs", "retaining-walls", "repair"];

describe("who is in the ad page test", () => {
  it("asks PostHog only for ad visitors on the five pages", () => {
    for (const page of PAGES) {
      expect(planVisit(page, "?gclid=abc", true)).toBe("ask");
      expect(planVisit(page, "", false)).toBe("control");
    }
  });

  it("always shows the Generator to someone a Generator ad sent, outside the test", () => {
    for (const page of PAGES) {
      expect(planVisit(page, "?gen=1&gclid=abc", true)).toBe("generator");
      expect(planVisit(page, "?gen=1", false)).toBe("generator");
    }
  });

  it("never touches /lp/estimate, whose own ad test is running", () => {
    expect(planVisit("estimate", "?gclid=abc", true)).toBe("control");
    expect(planVisit("estimate", "?gen=1", true)).toBe("control");
  });

  it("ignores any other gen value", () => {
    expect(planVisit("patios", "?gen=0", false)).toBe("control");
    expect(planVisit("patios", "?gen=yes", true)).toBe("ask");
  });
});
