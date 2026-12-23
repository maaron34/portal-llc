import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const track = vi.fn();
vi.mock("./analytics", () => ({ track: (...args: unknown[]) => track(...args) }));

import { funnel, funnelProps } from "./funnel";

describe("estimate funnel events", () => {
  const gtag = vi.fn();
  beforeEach(() => {
    track.mockClear();
    gtag.mockClear();
    vi.stubGlobal("window", { gtag });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends a step to PostHog and GA4 once each", () => {
    funnel("estimate_cta_click", { page: "repair", service: "repair", placement: "contact_bar" });
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("estimate_cta_click", { page: "repair", service: "repair", placement: "contact_bar" });
    expect(gtag).toHaveBeenCalledTimes(1);
    expect(gtag).toHaveBeenCalledWith("event", "estimate_cta_click", { page: "repair", service: "repair", placement: "contact_bar" });
  });

  it("keeps the first-input step out of GA4, which already counts form_start", () => {
    funnel("estimate_first_input", { page: "repair" });
    expect(track).toHaveBeenCalledTimes(1);
    expect(gtag).not.toHaveBeenCalled();
  });

  it("drops anything that is not one of the four known fields", () => {
    const dirty = { page: "repair", error: "phone", phone: "2065550100", name: "Pat", message: "my steps" } as never;
    expect(funnelProps(dirty)).toEqual({ page: "repair", error: "phone" });
    funnel("estimate_validation_error", dirty);
    expect(JSON.stringify([track.mock.calls, gtag.mock.calls])).not.toMatch(/2065550100|Pat|my steps/);
  });

  it("does nothing harmful when GA4 is not on the page", () => {
    vi.stubGlobal("window", {});
    expect(() => funnel("estimate_form_view", { page: "repair" })).not.toThrow();
    expect(track).toHaveBeenCalledTimes(1);
  });
});
