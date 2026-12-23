// The estimate funnel: how far a visitor gets between landing and sending the
// form. Before this, the only signals were a page view and a finished lead, so
// a page with 80 visits and no leads could not say where people stopped.
//
// Steps, in order:
//   estimate_cta_click         tapped a "Free estimate" button (placement says which)
//   estimate_form_view         the form came on screen
//   estimate_first_input       typed in or changed the first field
//   estimate_validation_error  the form was sent but a field was rejected
//   estimate_submit_error      the form was sent but saving the lead failed
// The finished lead stays where it was: lead_submitted (PostHog) and
// generate_lead (GA4), fired once after the server accepts the lead.
//
// Never pass a name, phone, email, address or message here. Only the page
// path, the service the page is about, a button placement and a fixed error
// category.

import { track } from "./analytics";

export type FunnelEvent =
  | "estimate_cta_click"
  | "estimate_form_view"
  | "estimate_first_input"
  | "estimate_validation_error"
  | "estimate_submit_error";

export type FunnelProps = {
  /** Which page, by its route name ("repair", "driveways"). */
  page: string;
  /** The service the form is preset to. */
  service?: string;
  /** Where the button sits: "contact_bar", "final_band". */
  placement?: string;
  /** A fixed category, never the visitor's text: "phone", "server_rejected", "network". */
  error?: string;
};

// GA4 already records form_start on its own, so the first-input step goes to
// PostHog only. Sending it twice would double the count in GA4.
const GA4_SKIP: ReadonlySet<FunnelEvent> = new Set(["estimate_first_input"]);

const ALLOWED_KEYS: ReadonlyArray<keyof FunnelProps> = ["page", "service", "placement", "error"];

/** Keeps only the four known keys, so a stray field can never reach analytics. */
export function funnelProps(props: FunnelProps): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ALLOWED_KEYS) {
    const value = props[key];
    if (typeof value === "string" && value) out[key] = value.slice(0, 40);
  }
  return out;
}

export function funnel(event: FunnelEvent, props: FunnelProps): void {
  const clean = funnelProps(props);
  track(event, clean);
  if (GA4_SKIP.has(event)) return;
  if (typeof window !== "undefined" && typeof window.gtag === "function") {
    window.gtag("event", event, clean);
  }
}
