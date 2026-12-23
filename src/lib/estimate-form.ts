// Takes a visitor to the estimate form on an ad landing page and puts keyboard
// focus on its heading. Focus goes to the heading and not to the first field,
// so a phone does not throw the keyboard up over the form before the visitor
// has seen it. A screen reader announces the heading.

export const ESTIMATE_FORM_ID = "estimate-form";
export const ESTIMATE_HEADING_ID = "estimate-form-heading";

export function goToEstimateForm(): void {
  if (typeof document === "undefined") return;
  const form = document.getElementById(ESTIMATE_FORM_ID);
  if (!form) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  form.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  document.getElementById(ESTIMATE_HEADING_ID)?.focus({ preventScroll: true });
  // Keep the address shareable and the back button sensible.
  if (window.location.hash !== `#${ESTIMATE_FORM_ID}`) {
    window.history.replaceState(window.history.state, "", `#${ESTIMATE_FORM_ID}`);
  }
}
