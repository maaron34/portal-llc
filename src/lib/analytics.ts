import posthog from "posthog-js";

// PostHog project "Portal" (Michael's own PostHog org, kept separate from 10Spot).
// A project API key is public by design: it can send events, never read them.
const POSTHOG_KEY = "phc_t3rMNKyu8e6AggJXVZJqzt36HtRPp6nEqUmLwedZHQTn";
const LIVE_HOST = "buildwithportal.com";

let started = false;

/**
 * Starts PostHog on the live site only. Deploy previews, localhost and the
 * build-time prerender (headless Chromium on localhost) never send events, so
 * campaign numbers count real visitors and nothing PostHog injects can be baked
 * into the prerendered HTML.
 */
export function initAnalytics(): void {
  if (started || typeof window === "undefined") return;
  if (window.location.hostname !== LIVE_HOST) return;
  if (navigator.webdriver) return;
  posthog.init(POSTHOG_KEY, {
    api_host: "https://us.i.posthog.com",
    capture_pageview: "history_change",
    person_profiles: "identified_only",
    session_recording: { maskAllInputs: true },
  });
  started = true;
}

/**
 * Records a named event with properties. Never pass a name, email, phone or
 * address: lead details live in the lead system, not in analytics.
 */
export function track(event: string, properties: Record<string, string | undefined> = {}): void {
  if (!started) return;
  posthog.capture(event, properties);
}

const FLAG_WAIT_MS = 1500;

/**
 * Asks PostHog which version of a test this visitor gets, and calls back once
 * with it. Reading the flag is what enters the visitor in the test, so it is
 * read only when the test is live and the answer came in time to be shown.
 * Otherwise the answer is undefined and the visitor is not counted.
 *
 * Returns a function that cancels the wait.
 */
export function readFlag(key: string, onValue: (value: string | undefined) => void): () => void {
  if (!started) return () => {};
  let settled = false;
  const settle = (value: string | undefined) => {
    if (settled) return;
    settled = true;
    window.clearTimeout(timer);
    onValue(value);
  };
  const timer = window.setTimeout(() => settle(undefined), FLAG_WAIT_MS);
  const stop = posthog.onFeatureFlags((active) => {
    if (settled) return;
    if (!active.includes(key)) return settle(undefined);
    const value = posthog.getFeatureFlag(key);
    settle(typeof value === "string" ? value : undefined);
  });
  return () => {
    settled = true;
    window.clearTimeout(timer);
    stop();
  };
}
