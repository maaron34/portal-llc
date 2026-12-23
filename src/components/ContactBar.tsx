import { useEffect, useState } from "react";
import { Mail, MessageSquare, Phone } from "lucide-react";
import { BUSINESS } from "../data/content";
import { track } from "../lib/analytics";
import { ESTIMATE_FORM_ID, goToEstimateForm } from "../lib/estimate-form";
import { funnel } from "../lib/funnel";

/**
 * One-tap contact, fixed to the bottom of the screen on phones
 * (Chris, 2026-10-04: people were typing the number off the site by hand).
 *
 * - Call goes to the Portal line, so voicemails and missed calls are recorded.
 * - Text goes to Chris's own cell (his preference) with a starter message, so
 *   the visitor only has to finish the sentence.
 * - The third button is Email on the main site. On an ad landing page it is
 *   "Free estimate" instead, which jumps to the form on that page. In the four
 *   weeks to 2026-12-22, 57 phone visits to the ad pages tapped this bar zero
 *   times and reached the form once, so the bar now carries the page's one job.
 *   Email stays in the page's closing section.
 *
 * Every tap is counted (contact_tap) with the visitor's channel and campaign,
 * which is how texts to his cell still count toward a channel.
 *
 * On an ad landing page the bar steps aside while the form is on screen or a
 * field has focus, so it never sits on top of the field being typed in or the
 * phone's keyboard.
 */
export default function ContactBar({ page, estimate }: { page: string; estimate?: { page: string; service?: string } }) {
  const tap = (method: string) => () => track("contact_tap", { method, page });
  const [aside, setAside] = useState(false);

  useEffect(() => {
    if (!estimate) return;
    const form = document.getElementById(ESTIMATE_FORM_ID);
    if (!form) return;
    let onScreen = false;
    let typing = false;
    const update = () => setAside(onScreen || typing);
    const isField = (el: EventTarget | null) =>
      el instanceof HTMLElement && form.contains(el) && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
    const onFocusIn = (e: FocusEvent) => {
      typing = isField(e.target);
      update();
    };
    const onFocusOut = () => {
      typing = false;
      update();
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    let observer: IntersectionObserver | undefined;
    if ("IntersectionObserver" in window) {
      observer = new IntersectionObserver(
        ([entry]) => {
          onScreen = entry.isIntersecting;
          update();
        },
        // The form counts as on screen once it fills a real part of the view.
        { rootMargin: "-25% 0px -25% 0px" },
      );
      observer.observe(form);
    }
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      observer?.disconnect();
    };
  }, [estimate]);

  const item =
    "flex flex-1 flex-col items-center justify-center gap-0.5 py-2.5 text-xs font-semibold no-underline text-portal-dark active:bg-portal-cream";
  return (
    <>
      {/* Keeps the last bit of each page clear of the bar. */}
      <div className="h-16 md:hidden" aria-hidden="true" />
      <nav
        aria-label="Contact Portal"
        hidden={aside}
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 flex border-t border-portal-warm bg-white"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <a href={BUSINESS.phoneHref} onClick={tap("call")} className={item}>
          <Phone size={20} className="text-portal-accent" />
          Call
        </a>
        <a href={BUSINESS.textHref} onClick={tap("text")} className={`${item} border-x border-portal-light`}>
          <MessageSquare size={20} className="text-portal-accent" />
          Text
        </a>
        {estimate ? (
          <a
            href={`#${ESTIMATE_FORM_ID}`}
            onClick={(e) => {
              e.preventDefault();
              track("contact_tap", { method: "estimate", page });
              funnel("estimate_cta_click", { ...estimate, placement: "contact_bar" });
              goToEstimateForm();
            }}
            className="m-1.5 flex flex-[1.7] items-center justify-center rounded-lg bg-portal-accent px-3 text-base font-bold text-white no-underline active:bg-portal-accent-dark"
          >
            Free estimate
          </a>
        ) : (
          <a href={BUSINESS.emailHref} onClick={tap("email")} className={item}>
            <Mail size={20} className="text-portal-accent" />
            Email
          </a>
        )}
      </nav>
    </>
  );
}
