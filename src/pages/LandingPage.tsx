import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle, Phone, Star } from "lucide-react";
import SEO from "../components/SEO";
import ContactBar from "../components/ContactBar";
import GeneratorHero from "../components/GeneratorHero";
import { BUSINESS } from "../data/content";
import {
  LANDING_PAGES,
  landingReviews,
  type LandingPageData,
  type LandingPhoto,
} from "../data/landing-pages";
import { track } from "../lib/analytics";
import { trackOpenAILead } from "../lib/openai-pixel";
import { attributionAnalytics, attributionPayload } from "../lib/attribution";
import { submitLead } from "../lib/lead-capture";
import { funnel } from "../lib/funnel";
import { ESTIMATE_FORM_ID, ESTIMATE_HEADING_ID, goToEstimateForm } from "../lib/estimate-form";
import { usePageVersion } from "../lib/page-test";
import PhotoUpload from "../components/PhotoUpload";
import NotFound from "./NotFound";
import { FORM_VERSION, HEARD_ABOUT_OPTIONS, SELECT_ARROW_CLASS, fullAddress, isUsPhone } from "../lib/lead-fields";

type FormData = {
  name: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  heardAbout: string;
  heardAboutOther: string;
  projectType: string;
  ownerStatus: string;
  timeline: string;
  message: string;
};

function isQualifiedLead(data: FormData): boolean {
  return data.timeline === "asap" || data.timeline === "1-3-months";
}

// Fired once, and only after the server has accepted the lead, so the ad
// platforms count leads that reached Chris and nothing else.
function firePixelEvents(data: FormData) {
  if (typeof window !== "undefined" && window.fbq) {
    window.fbq("track", "Lead");
  }
  trackOpenAILead();

  if (isQualifiedLead(data)) {
    if (typeof window !== "undefined" && window.fbq) {
      window.fbq("trackCustom", "QualifiedLead", {
        projectType: data.projectType,
        timeline: data.timeline,
      });
    }
    if (typeof window !== "undefined" && window.gtag) {
      window.gtag("event", "qualified_lead", {
        project_type: data.projectType,
        timeline: data.timeline,
      });
    }
  }

  track("lead_submitted", {
    form: "landing_page",
    project_type: data.projectType,
    timeline: data.timeline,
    qualified: isQualifiedLead(data) ? "yes" : "no",
    heard_about: data.heardAbout || undefined,
    ...attributionAnalytics(),
  });

  if (typeof window !== "undefined" && window.gtag) {
    window.gtag("event", "generate_lead", {
      event_category: "form",
      event_label: "landing_page",
    });
  }
}

const PROJECT_TYPES = [
  { value: "", label: "Choose one" },
  { value: "driveway", label: "Driveway" },
  { value: "patio", label: "Patio" },
  { value: "walkway-stairs", label: "Steps or walkway" },
  { value: "retaining-wall", label: "Retaining wall" },
  { value: "foundation", label: "Foundation" },
  { value: "repair", label: "Repair or reconditioning" },
  { value: "other", label: "Something else" },
];

const TIMELINE_OPTIONS = [
  { value: "", label: "Choose one (optional)" },
  { value: "asap", label: "As soon as possible" },
  { value: "1-3-months", label: "In 1 to 3 months" },
  { value: "exploring", label: "Just exploring options" },
];

/**
 * The phone-sized copies made by scripts/optimize-lp-images.sh. The originals
 * run up to 4 MB, which is most of why these pages were slow to show a photo
 * on a phone.
 */
function sized(src: string, width: 640 | 1280): string {
  const base = src
    .replace(/^\/images\//, "")
    .replace(/\.(jpe?g|png)$/i, "")
    .replace(/\//g, "-");
  return `/images/lp/${base}-${width}.webp`;
}

function Photo({
  photo,
  sizes,
  className,
  eager,
}: {
  photo: LandingPhoto;
  sizes: string;
  className: string;
  eager?: boolean;
}) {
  return (
    <img
      src={sized(photo.src, 1280)}
      srcSet={`${sized(photo.src, 640)} 640w, ${sized(photo.src, 1280)} 1280w`}
      sizes={sizes}
      alt={photo.alt}
      className={className}
      style={photo.focus ? { objectPosition: photo.focus } : undefined}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : undefined}
      decoding="async"
    />
  );
}

function Stars({ size }: { size: number }) {
  return (
    <span className="flex gap-0.5" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((s) => (
        <Star key={s} size={size} className="text-yellow-500 fill-yellow-500" />
      ))}
    </span>
  );
}

function HeroPhotos({ page }: { page: LandingPageData }) {
  if (page.hero.kind === "single") {
    return (
      <Photo
        photo={page.hero.photo}
        sizes="(min-width: 1024px) 560px, 100vw"
        className="w-full aspect-[16/10] object-cover rounded-xl"
        eager
      />
    );
  }
  const tag = "absolute left-2 bottom-2 rounded px-2 py-1 text-[11px] font-bold tracking-wider text-white";
  return (
    <figure className="m-0">
      <div className="grid grid-cols-2 gap-2">
        <div className="relative">
          <Photo
            photo={page.hero.before}
            sizes="(min-width: 1024px) 280px, 50vw"
            className="w-full aspect-square lg:aspect-[4/5] object-cover rounded-xl"
            eager
          />
          <span className={`${tag} bg-portal-dark`}>BEFORE</span>
        </div>
        <div className="relative">
          <Photo
            photo={page.hero.after}
            sizes="(min-width: 1024px) 280px, 50vw"
            className="w-full aspect-square lg:aspect-[4/5] object-cover rounded-xl"
            eager
          />
          <span className={`${tag} bg-portal-accent`}>AFTER</span>
        </div>
      </div>
      <figcaption className="mt-2 text-sm text-portal-mid">{page.hero.caption}</figcaption>
    </figure>
  );
}

function LeadForm({
  page,
  onSubmit,
  submitting,
  error,
}: {
  page: LandingPageData;
  onSubmit: (data: FormData) => void;
  submitting: boolean;
  error: string;
}) {
  const [formState, setFormState] = useState<FormData>({
    name: "",
    phone: "",
    email: "",
    address: "",
    city: "",
    heardAbout: "",
    heardAboutOther: "",
    projectType: page.defaultProjectType,
    ownerStatus: "",
    timeline: "",
    message: "",
  });
  const [phoneError, setPhoneError] = useState("");
  const uid = useId();
  const id = (field: string) => `${uid}-${field}`;
  const started = useRef(false);
  const invalidReported = useRef(false);
  const where = { page: page.slug, service: formState.projectType || undefined };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => {
    if (!started.current) {
      started.current = true;
      funnel("estimate_first_input", where);
    }
    setFormState((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isUsPhone(formState.phone)) {
      setPhoneError("Please enter a 10-digit phone number so we can reach you.");
      funnel("estimate_validation_error", { ...where, error: "phone" });
      document.getElementById(id("phone"))?.focus();
      return;
    }
    setPhoneError("");
    onSubmit(formState);
  };

  // The browser stops a submit with an empty required field before our own
  // handler runs. It reports each empty field; one event per attempt is enough.
  const handleInvalid = () => {
    if (invalidReported.current) return;
    invalidReported.current = true;
    funnel("estimate_validation_error", { ...where, error: "required" });
    setTimeout(() => {
      invalidReported.current = false;
    }, 500);
  };

  const inputClass =
    "w-full px-4 py-3 rounded-lg border border-portal-warm bg-white text-portal-dark text-base focus:outline-none focus:ring-2 focus:ring-portal-accent focus:border-transparent";
  const selectClass = `${inputClass} ${SELECT_ARROW_CLASS}`;
  const labelClass = "block text-sm font-semibold text-portal-dark mb-1.5";
  const optional = <span className="font-normal text-portal-mid"> (optional)</span>;
  const shownError = phoneError || error;

  return (
    <form onSubmit={handleSubmit} onInvalidCapture={handleInvalid} className="space-y-4">
      <div>
        <label htmlFor={id("projectType")} className={labelClass}>
          What do you need?
        </label>
        <select
          id={id("projectType")}
          name="projectType"
          value={formState.projectType}
          onChange={handleChange}
          className={selectClass}
        >
          {PROJECT_TYPES.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor={id("message")} className={labelClass}>
          Describe your project
        </label>
        <textarea
          id={id("message")}
          name="message"
          rows={3}
          required
          placeholder={page.messagePrompt}
          value={formState.message}
          onChange={handleChange}
          className={`${inputClass} placeholder:text-portal-mid resize-y`}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor={id("name")} className={labelClass}>
            Name
          </label>
          <input
            id={id("name")}
            type="text"
            name="name"
            required
            autoComplete="name"
            value={formState.name}
            onChange={handleChange}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={id("phone")} className={labelClass}>
            Phone
          </label>
          <input
            id={id("phone")}
            type="tel"
            name="phone"
            required
            inputMode="tel"
            autoComplete="tel"
            aria-invalid={phoneError ? true : undefined}
            aria-describedby={shownError ? id("error") : undefined}
            value={formState.phone}
            onChange={handleChange}
            className={inputClass}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="sm:col-span-2">
          <label htmlFor={id("address")} className={labelClass}>
            Street address of the project
          </label>
          <input
            id={id("address")}
            type="text"
            name="address"
            required
            autoComplete="address-line1"
            value={formState.address}
            onChange={handleChange}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={id("city")} className={labelClass}>
            City
          </label>
          <input
            id={id("city")}
            type="text"
            name="city"
            required
            autoComplete="address-level2"
            value={formState.city}
            onChange={handleChange}
            className={inputClass}
          />
        </div>
      </div>

      <div>
        <label htmlFor={id("email")} className={labelClass}>
          Email{optional}
        </label>
        <input
          id={id("email")}
          type="email"
          name="email"
          autoComplete="email"
          value={formState.email}
          onChange={handleChange}
          className={inputClass}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor={id("timeline")} className={labelClass}>
            When would you like to start?
          </label>
          <select
            id={id("timeline")}
            name="timeline"
            value={formState.timeline}
            onChange={handleChange}
            className={selectClass}
          >
            {TIMELINE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={id("heardAbout")} className={labelClass}>
            How did you hear about us?
          </label>
          <select
            id={id("heardAbout")}
            name="heardAbout"
            value={formState.heardAbout}
            onChange={handleChange}
            className={selectClass}
          >
            {HEARD_ABOUT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
        {formState.heardAbout === "other" && (
          <input
            type="text"
            name="heardAboutOther"
            maxLength={120}
            aria-label="Where did you hear about us?"
            placeholder="Where did you hear about us?"
            value={formState.heardAboutOther}
            onChange={handleChange}
            className={`${inputClass} sm:col-span-2 placeholder:text-portal-mid`}
          />
        )}
      </div>

      <p id={id("error")} role="alert" className={shownError ? "text-red-600 text-sm font-medium" : "sr-only"}>
        {shownError}
      </p>
      <button
        type="submit"
        disabled={submitting}
        className="w-full px-8 py-4 bg-portal-accent text-white font-bold text-lg rounded-lg border-none cursor-pointer hover:bg-portal-accent-dark transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {submitting ? "Sending..." : "Get a free estimate"}
      </button>
      <p className="text-sm text-portal-mid text-center">{page.photoTip} You can add photos after you send this.</p>
    </form>
  );
}

const STEPS = [
  { title: "Send the form", desc: "Tell us what you want built or fixed." },
  { title: "We call you back", desc: "We ask a few questions about the job." },
  { title: "You get a free estimate", desc: "It starts with a phone or video call. We visit if the job needs it." },
  { title: "We schedule the work", desc: "The same crew, start to finish." },
];

const SITE_LINKS = [
  { href: "/", label: "Home" },
  { href: "/services/", label: "Services" },
  { href: "/projects/", label: "Projects" },
  { href: "/reviews/", label: "Reviews" },
  { href: "/about/", label: "About" },
];

export default function LandingPage() {
  const { slug } = useParams<{ slug: string }>();
  const [submitted, setSubmitted] = useState(false);
  const [upload, setUpload] = useState<{ id?: string; token?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const sending = useRef(false);
  const doneHeading = useRef<HTMLHeadingElement>(null);
  const page = slug ? LANDING_PAGES[slug] : null;
  const pageSlug = page?.slug;
  const version = usePageVersion(pageSlug);

  // Count the form coming on screen, once per visit to the page.
  useEffect(() => {
    if (!pageSlug || !("IntersectionObserver" in window)) return;
    const form = document.getElementById(ESTIMATE_FORM_ID);
    if (!form) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        funnel("estimate_form_view", { page: pageSlug });
        observer.disconnect();
      },
      { threshold: 0.25 },
    );
    observer.observe(form);
    return () => observer.disconnect();
  }, [pageSlug]);

  // After a lead is accepted, move focus to the confirmation so a screen
  // reader announces it and the phone shows it without scrolling.
  useEffect(() => {
    if (submitted) doneHeading.current?.focus();
  }, [submitted]);

  if (!page) return <NotFound />;

  const handleFormSubmit = async (data: FormData) => {
    // A second tap while the first request is in flight must not send twice.
    if (sending.current) return;
    sending.current = true;
    setSubmitting(true);
    setError("");

    // Canonical capture: Supabase insert + queued email to Chris. Success UI
    // is gated on this response. If it fails, the lead went nowhere, so the
    // visitor must see the error and the call-us fallback. project_type /
    // timeline / owner_status / source ride along in the lead's `raw`.
    const result = await submitLead({
      name: data.name,
      email: data.email,
      phone: data.phone,
      address: fullAddress(data.address, data.city),
      street: data.address.trim(),
      city: data.city.trim(),
      heard_about: data.heardAbout,
      heard_about_other: data.heardAbout === "other" ? data.heardAboutOther.trim() || undefined : undefined,
      form_version: FORM_VERSION,
      message: data.message,
      project_type: data.projectType,
      timeline: data.timeline,
      owner_status: data.ownerStatus,
      source: `Landing Page - ${page.headline.replace(/\s+/g, " ")}`,
      ...attributionPayload(),
    });

    if (result.ok) {
      firePixelEvents(data);
      setUpload({ id: result.id, token: result.upload_token });
      setSubmitted(true);
    } else {
      // A validation message names what to fix; anything else is our failure, not theirs.
      funnel("estimate_submit_error", {
        page: page.slug,
        service: data.projectType || undefined,
        error: result.error ? "server_rejected" : "network",
      });
      setError(result.error || "Something went wrong on our end. Please call us and we will take it from there.");
    }
    sending.current = false;
    setSubmitting(false);
  };

  const reviews = landingReviews(page);
  const [leadReview, ...moreReviews] = reviews;
  const ctaClick = (placement: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    funnel("estimate_cta_click", { page: page.slug, service: page.defaultProjectType || undefined, placement });
    goToEstimateForm();
  };

  return (
    <>
      <SEO seo={page.seo} />

      {/* Top bar: logo and phone only. The logo goes to the homepage, for people
          who want to look around before they ask for an estimate. */}
      <div className="bg-portal-dark text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between">
          <a href="/" aria-label="Portal Seattle Concrete home" className="flex items-center gap-3 text-white no-underline">
            <img
              src="/images/brand/portal-logo-small.webp"
              alt=""
              width={320}
              height={195}
              className="h-12 sm:h-14 w-auto rounded-md bg-white p-1.5"
            />
            <span className="font-bold text-lg hidden sm:inline" aria-hidden="true">Portal Seattle Concrete</span>
          </a>
          <a
            href={BUSINESS.phoneHref}
            className="flex items-center gap-2 py-2.5 text-white font-bold text-base no-underline hover:text-portal-accent transition-colors"
          >
            <Phone size={18} />
            {BUSINESS.phone}
          </a>
        </div>
      </div>

      <main>
        {/* The job, the proof and the form, together. On a phone the order is
            headline, photo, form, then what happens next. */}
        <section className="pt-8 pb-12 sm:pt-12 sm:pb-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-8 lg:items-start">
            <div>
              <h1 className="text-[1.75rem] sm:text-4xl font-extrabold text-portal-dark leading-tight mb-3 whitespace-pre-line">
                {page.headline}
              </h1>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-portal-dark mb-4">
                <Stars size={18} />
                <span>
                  {BUSINESS.ratingLabel} from {BUSINESS.reviewCount}+ reviews
                </span>
              </p>
              <p className="text-lg text-portal-gray mb-6 max-w-xl">{page.subheadline}</p>
              {version === "generator" ? <GeneratorHero page={page.slug} /> : <HeroPhotos page={page} />}
            </div>

            <div
              id={ESTIMATE_FORM_ID}
              className="scroll-mt-4 lg:row-span-2 lg:col-start-2 lg:row-start-1"
            >
              {submitted ? (
                <div role="status" className="bg-portal-cream rounded-xl p-6 sm:p-8 text-center">
                  <CheckCircle size={44} className="text-portal-accent mx-auto mb-3" />
                  <h2
                    ref={doneHeading}
                    tabIndex={-1}
                    className="text-2xl font-bold text-portal-dark mb-2 focus:outline-none"
                  >
                    Request received
                  </h2>
                  <p className="text-portal-gray mb-4">
                    We will call you back. You can also reach us now.
                  </p>
                  <a
                    href={BUSINESS.phoneHref}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-portal-accent text-white font-bold rounded-lg no-underline hover:bg-portal-accent-dark transition-colors"
                  >
                    <Phone size={18} />
                    Call {BUSINESS.phone}
                  </a>
                  <PhotoUpload leadId={upload.id} token={upload.token} />
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-portal-warm p-5 sm:p-8">
                  <h2
                    id={ESTIMATE_HEADING_ID}
                    tabIndex={-1}
                    className="text-2xl font-bold text-portal-dark mb-1 focus:outline-none"
                  >
                    Get a free estimate
                  </h2>
                  <p className="text-sm text-portal-mid mb-5">
                    No obligation. We start with a phone or video{"\u00A0"}call.
                  </p>
                  <LeadForm page={page} onSubmit={handleFormSubmit} submitting={submitting} error={error} />
                </div>
              )}
            </div>

            <div>
              <h2 className="text-2xl font-bold text-portal-dark mb-5">What happens next</h2>
              <ol className="list-none p-0 m-0 space-y-4">
                {STEPS.map((step, i) => (
                  <li key={step.title} className="flex gap-4">
                    <span className="w-6 shrink-0 text-xl font-extrabold text-portal-accent" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div>
                      <h3 className="font-bold text-portal-dark text-base m-0">{step.title}</h3>
                      <p className="text-portal-mid text-sm mt-0.5 mb-0">{step.desc}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <p className="mt-6 mb-0 text-sm text-portal-mid">
                Licensed, bonded, and insured. WA contractor license {BUSINESS.license}. Owner Chris has{" "}
                {BUSINESS.founderYearsExperience}+ years in construction.
              </p>

              {leadReview && (
                <figure className="mt-8 m-0 pt-6 border-t border-portal-light">
                  <Stars size={16} />
                  <blockquote className="m-0 mt-2 text-portal-gray italic">"{leadReview.text}"</blockquote>
                  <figcaption className="mt-2 text-sm font-semibold text-portal-accent-dark">
                    {leadReview.author}
                  </figcaption>
                </figure>
              )}
            </div>
          </div>
        </section>

        {/* Reviews */}
        {moreReviews.length > 0 && (
          <section className="py-12 sm:py-16 bg-portal-cream">
            <div className="max-w-6xl mx-auto px-4 sm:px-6">
              <h2 className="text-2xl sm:text-3xl font-bold text-portal-dark mb-8">
                What Seattle homeowners{"\u00A0"}say
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {moreReviews.slice(0, 3).map((review) => (
                  <figure key={review.author} className="m-0 bg-white rounded-xl p-6 border border-portal-light">
                    <Stars size={16} />
                    <blockquote className="m-0 mt-3 text-portal-gray text-sm leading-relaxed">
                      "{review.text}"
                    </blockquote>
                    <figcaption className="mt-3 text-portal-dark font-semibold text-sm">{review.author}</figcaption>
                  </figure>
                ))}
              </div>
              <p className="mt-6 mb-0">
                <a
                  href="/reviews/"
                  className="text-portal-accent-dark font-semibold text-sm underline hover:text-portal-dark transition-colors"
                >
                  Read all {BUSINESS.reviewCount} reviews
                </a>
              </p>
            </div>
          </section>
        )}

        {/* Gallery */}
        <section className="py-12 sm:py-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <h2 className="text-2xl sm:text-3xl font-bold text-portal-dark mb-8">{page.galleryTitle}</h2>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {page.gallery.map((photo) => (
                <Photo
                  key={photo.src}
                  photo={photo}
                  sizes="(min-width: 1024px) 280px, 50vw"
                  className="w-full aspect-square object-cover rounded-xl"
                />
              ))}
            </div>
            <p className="mt-6 mb-0">
              <a
                href="/projects/"
                className="text-portal-accent-dark font-semibold text-sm underline hover:text-portal-dark transition-colors"
              >
                See more of our projects
              </a>
            </p>
          </div>
        </section>

        {/* Closing band */}
        <section className="py-12 sm:py-16 bg-portal-dark text-white">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
            <h2 className="text-2xl sm:text-3xl font-bold mb-6">Talk to us about your{"\u00A0"}project</h2>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <a
                href={`#${ESTIMATE_FORM_ID}`}
                onClick={ctaClick("final_band")}
                className="inline-flex items-center justify-center px-8 py-4 bg-portal-accent text-white font-bold text-lg rounded-lg no-underline hover:bg-portal-accent-dark transition-colors"
              >
                Get a free estimate
              </a>
              <a
                href={BUSINESS.phoneHref}
                className="inline-flex items-center justify-center gap-2 px-8 py-4 border border-white/40 text-white font-bold text-lg rounded-lg no-underline hover:border-white transition-colors"
              >
                <Phone size={20} />
                Call {BUSINESS.phone}
              </a>
            </div>
            <p className="text-white/80 text-sm mt-5">
              Or email{" "}
              <a href={BUSINESS.emailHref} className="text-white underline">
                {BUSINESS.email}
              </a>
            </p>
            <p className="text-white/60 text-sm mt-4">
              Licensed, bonded, and insured
              <br />
              WA contractor license {BUSINESS.license}
            </p>
          </div>
        </section>
      </main>

      {/* The rest of the site, last on the page so the form stays first. */}
      <footer className="bg-portal-dark text-white">
        <nav
          aria-label="Rest of the site"
          className="max-w-6xl mx-auto px-3 sm:px-6 py-4 border-t border-white/15 flex items-center justify-center sm:gap-x-4"
        >
          {SITE_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="px-1 min-[340px]:px-[5px] min-[375px]:px-2 sm:px-3 py-3 text-white/80 text-[13px] min-[375px]:text-sm font-semibold no-underline hover:text-white transition-colors"
            >
              {link.label}
            </a>
          ))}
        </nav>
      </footer>
      <ContactBar page="landing" estimate={{ page: page.slug, service: page.defaultProjectType || undefined }} />
    </>
  );
}
