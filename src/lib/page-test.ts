// The ad page test: does putting the Concrete Generator at the top of an ad
// page get more visitors to do something? Plan and rules: docs/generator-page-test.md.
//
// Version A ("control") is the page as it is. Version B ("generator") swaps the
// top photo for a box that takes a photo of the visitor's own concrete.
//
// Who is in it: people who came from a paid ad, on the five pages below, once
// the PostHog experiment is launched. Everyone else sees version A and is not
// counted. PostHog only hears about a visitor (the exposure) when this file
// reads the flag, so nothing else may read it.
//
// /lp/estimate is left out on purpose: another ad test measures that page.

import { useEffect, useState } from "react";
import { readFlag } from "./analytics";
import { isAdVisit } from "./attribution";

export const PAGE_TEST_FLAG = "lp-generator-hero";
const TEST_PAGES: ReadonlySet<string> = new Set(["driveways", "patios", "stairs", "retaining-walls", "repair"]);

export type PageVersion = "control" | "generator";

/**
 * What to do for this visit, before PostHog is asked.
 * - "generator": a Generator ad sent them (?gen=1). The ad promised the tool, so
 *   they always get it, and they are not part of the page test.
 * - "ask": in the test, let the flag decide.
 * - "control": today's page.
 */
export function planVisit(slug: string, search: string, fromAd: boolean): PageVersion | "ask" {
  if (!TEST_PAGES.has(slug)) return "control";
  if (new URLSearchParams(search).get("gen") === "1") return "generator";
  return fromAd ? "ask" : "control";
}

/** The version to show. Starts as today's page, which is also what the prerendered HTML holds. */
export function usePageVersion(slug: string | undefined): PageVersion {
  const [version, setVersion] = useState<PageVersion>("control");

  useEffect(() => {
    if (!slug) return;
    let live = true;
    const show = (v: PageVersion) => {
      if (live) setVersion(v);
    };
    const plan = planVisit(slug, window.location.search, isAdVisit());
    if (plan === "ask") {
      const cancel = readFlag(PAGE_TEST_FLAG, (value) => show(value === "generator" ? "generator" : "control"));
      return () => {
        live = false;
        cancel();
      };
    }
    // Off the effect's own tick, so the first paint matches the prerendered page.
    const timer = window.setTimeout(() => show(plan), 0);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [slug]);

  return version;
}
