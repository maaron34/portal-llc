import { useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import {
  Phone,
  Star,
  Shield,
  Clock,
  Award,
  CheckCircle,
  ExternalLink,
} from "lucide-react";
import SEO from "../components/SEO";
import ContactBar from "../components/ContactBar";
import { BUSINESS } from "../data/content";
import { LANDING_PAGES } from "../data/landing-pages";
import { track } from "../lib/analytics";
import { trackOpenAILead } from "../lib/openai-pixel";
import { attributionAnalytics, attributionPayload } from "../lib/attribution";
import { submitLead } from "../lib/lead-capture";
import PhotoUpload from "../components/PhotoUpload";
import { FORM_VERSION, HEARD_ABOUT_OPTIONS, fullAddress, isUsPhone } from "../lib/lead-fields";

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
  const timelineOk =
    data.timeline === "asap" || data.timeline === "1-3-months";
  return timelineOk;
}

function firePixelEvents(data: FormData) {
  // Meta Pixel: always fire Lead event on form submit
  if (typeof window !== "undefined" && window.fbq) {
    window.fbq("track", "Lead");
  }
  trackOpenAILead();

  // Only fire QualifiedLead for leads that pass MQL filter
  if (isQualifiedLead(data)) {
    if (typeof window !== "undefined" && window.fbq) {
      window.fbq("trackCustom", "QualifiedLead", {
        projectType: data.projectType,
        timeline: data.timeline,
      });
    }
    // GA4 custom event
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

  // GA4: always track form submission
  if (typeof window !== "undefined" && window.gtag) {
    window.gtag("event", "generate_lead", {
      event_category: "form",
      event_label: "landing_page",
    });
  }
}

const TRUST_ICONS = [
  { icon: Star, label: "100+ Five-Star Reviews" },
  { icon: Shield, label: "Licensed & Insured" },
  { icon: Award, label: "35+ Years Experience" },
  { icon: Clock, label: "Free Estimates" },
];

const PROJECT_TYPES = [
  { value: "", label: "Select project type..." },
  { value: "driveway", label: "Driveway" },
  { value: "patio", label: "Patio" },
  { value: "walkway-stairs", label: "Walkway & Stairs" },
  { value: "retaining-wall", label: "Retaining Wall" },
  { value: "foundation", label: "Foundation" },
  { value: "repair", label: "Repair / Reconditioning" },
  { value: "other", label: "Other" },
];

const TIMELINE_OPTIONS = [
  { value: "", label: "Select..." },
  { value: "asap", label: "ASAP" },
  { value: "1-3-months", label: "1-3 months" },
  { value: "exploring", label: "Just exploring options" },
];

// Budget removed from form per feedback -- captures via conversation instead

function LeadForm({
  onSubmit,
  defaultProjectType,
  submitting,
  error,
}: {
  onSubmit: (data: FormData) => void;
  defaultProjectType: string;
  submitting?: boolean;
  error?: string;
}) {
  const [formState, setFormState] = useState<FormData>({
    name: "",
    phone: "",
    email: "",
    address: "",
    city: "",
    heardAbout: "",
    heardAboutOther: "",
    projectType: defaultProjectType,
    ownerStatus: "",
    timeline: "",
    message: "",
  });

  const handleChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >
  ) => {
    setFormState((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const [phoneError, setPhoneError] = useState("");
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isUsPhone(formState.phone)) {
      setPhoneError("Please enter a 10-digit phone number so Chris can reach you.");
      return;
    }
    setPhoneError("");
    onSubmit(formState);
  };

  const inputClass =
    "w-full px-4 py-3 rounded-lg border border-portal-warm bg-white text-portal-dark text-base focus:outline-none focus:ring-2 focus:ring-portal-accent focus:border-transparent";
  const selectClass = `${inputClass} appearance-none bg-[url('data:image/svg+xml;charset=UTF-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2212%22%20height%3D%2212%22%20viewBox%3D%220%200%2012%2012%22%3E%3Cpath%20fill%3D%22%236b6b6b%22%20d%3D%22M6%208L1%203h10z%22%2F%3E%3C%2Fsvg%3E')] bg-no-repeat bg-[right_12px_center]`;
  const labelClass = "block text-sm font-semibold text-portal-dark mb-1.5";

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelClass}>Name *</label>
          <input
            type="text"
            name="name"
            required
            value={formState.name}
            onChange={handleChange}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>Phone *</label>
          <input
            type="tel"
            name="phone"
            required
            value={formState.phone}
            onChange={handleChange}
            className={inputClass}
          />
        </div>
      </div>

      <div>
        <label className={labelClass}>Email</label>
        <input
          type="email"
          name="email"
          autoComplete="email"
          value={formState.email}
          onChange={handleChange}
          className={inputClass}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="sm:col-span-2">
          <label className={labelClass}>Street address *</label>
          <input
            type="text"
            name="address"
            required
            autoComplete="street-address"
            value={formState.address}
            onChange={handleChange}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>City *</label>
          <input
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
        <label className={labelClass}>What type of project?</label>
        <select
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
        <label className={labelClass}>Ideal start date?</label>
        <select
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
        <label className={labelClass}>Describe your project *</label>
        <textarea
          name="message"
          rows={3}
          required
          placeholder="Tell us about the project, timeline, or any questions you have."
          value={formState.message}
          onChange={handleChange}
          className={`${inputClass} placeholder:text-portal-warm resize-y`}
        />
      </div>

      <div>
        <label className={labelClass}>How did you hear about us?</label>
        <select name="heardAbout" value={formState.heardAbout} onChange={handleChange} className={selectClass}>
          {HEARD_ABOUT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {formState.heardAbout === "other" && (
          <input
            type="text"
            name="heardAboutOther"
            maxLength={120}
            placeholder="Where did you hear about us?"
            value={formState.heardAboutOther}
            onChange={handleChange}
            className={`${inputClass} mt-3 placeholder:text-portal-warm`}
          />
        )}
      </div>

      {(phoneError || error) && (
        <p className="text-red-600 text-sm font-medium">{phoneError || error}</p>
      )}
      <button
        type="submit"
        disabled={submitting}
        className="w-full px-8 py-4 bg-portal-accent text-white font-bold text-lg rounded-lg border-none cursor-pointer hover:bg-portal-accent-dark transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {submitting ? "Sending..." : "Get Your Free Estimate"}
      </button>
    </form>
  );
}

export default function LandingPage() {
  const { slug } = useParams<{ slug: string }>();
  const [submitted, setSubmitted] = useState(false);
  const [upload, setUpload] = useState<{ id?: string; token?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const page = slug ? LANDING_PAGES[slug] : null;

  if (!page) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-portal-mid text-lg">Page not found.</p>
      </div>
    );
  }

  const handleFormSubmit = async (data: FormData) => {
    setSubmitting(true);
    setError("");

    // Canonical capture: Supabase insert + queued email to Chris. Success UI
    // is gated on this response — if it fails, the lead went nowhere, so the
    // visitor must see the error and the call-us fallback. project_type /
    // timeline / owner_status / source ride along in the lead's `raw` until
    // we promote them to columns.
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
      source: `Landing Page - ${page.headline}`,
      ...attributionPayload(),
    });

    if (result.ok) {
      // Pixels fire only on confirmed capture so ad platforms optimize on
      // leads that actually reached us.
      firePixelEvents(data);
      setUpload({ id: result.id, token: result.upload_token });
      setSubmitted(true);
    } else {
      // A validation message names what to fix; anything else is our failure, not theirs.
      setError(result.error || "Something went wrong. Please call us directly.");
    }
    setSubmitting(false);
  };

  // reviews[0] is quoted in the form-side callout, so the grid starts at the
  // next one. A second row only shows when it fills all three columns.
  const gridReviews = page.reviews.slice(1, 4);
  const nextRow = page.reviews.slice(4, 7);
  const extraReviews = nextRow.length === 3 ? nextRow : [];

  return (
    <>
      <SEO seo={page.seo} />

      {/* Minimal top bar - phone only, no navigation */}
      <div className="bg-portal-dark text-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/images/brand/portal-logo-new.jpeg"
              alt="Portal"
              className="h-8 w-auto rounded"
            />
            <span className="font-bold text-base hidden sm:inline">
              Portal
            </span>
          </div>
          <a
            href={BUSINESS.phoneHref}
            className="flex items-center gap-2 text-white font-bold text-base no-underline hover:text-portal-accent transition-colors"
          >
            <Phone size={18} />
            {BUSINESS.phone}
          </a>
        </div>
      </div>

      {/* Hero */}
      <section className="relative">
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${page.heroImage})` }}
        />
        <div className="absolute inset-0 bg-portal-dark/40" />
        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 py-16 sm:py-24 text-center text-white">
          <h1 className="text-3xl sm:text-5xl font-extrabold mb-4 leading-tight">
            {page.headline}
          </h1>
          <div className="flex items-center justify-center gap-1 mb-4">
            {[1, 2, 3, 4, 5].map((s) => (
              <Star
                key={s}
                size={22}
                className="text-yellow-400 fill-yellow-400"
              />
            ))}
            <span className="ml-2 text-white/90 font-semibold text-base">
              {BUSINESS.reviewCount}+ Five-Star Reviews
            </span>
          </div>
          <p className="text-lg sm:text-xl text-white/90 max-w-2xl mx-auto mb-8 whitespace-pre-line">
            {page.subheadline}
          </p>
          <a
            href="#estimate-form"
            className="inline-block px-8 py-4 bg-portal-accent text-white font-bold text-lg rounded-lg no-underline hover:bg-portal-accent-dark transition-colors"
          >
            Get Your Free Estimate
          </a>
        </div>
      </section>

      {/* Trust badges */}
      <section className="bg-portal-cream border-b border-portal-light">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {TRUST_ICONS.map((badge, i) => (
              <div
                key={i}
                className="flex items-center gap-2 justify-center text-portal-dark"
              >
                <badge.icon
                  size={20}
                  className="text-portal-accent shrink-0"
                />
                <span className="text-sm font-semibold">{badge.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* What to expect + Form */}
      <section id="estimate-form" className="py-12 sm:py-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
            {/* Left: What to expect */}
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-portal-dark mb-6">
                Here's What Happens Next
              </h2>
              <div className="space-y-6">
                {[
                  {
                    step: "1",
                    title: "Fill out the form",
                    desc: "Tell us about your project. Takes 60 seconds.",
                  },
                  {
                    step: "2",
                    title: "We call you back ASAP",
                    desc: "Usually within a couple hours, always within 24 hours.",
                  },
                  {
                    step: "3",
                    title: "Free estimate",
                    desc: "We start with a phone or video estimate, then follow up on site if needed.",
                  },
                  {
                    step: "4",
                    title: "We schedule your project",
                    desc: "You get a clear start date up front. Same crew, owner on site.",
                  },
                ].map((item) => (
                  <div key={item.step} className="flex gap-4">
                    <div className="w-10 h-10 rounded-full bg-portal-accent text-white font-bold flex items-center justify-center shrink-0 text-lg">
                      {item.step}
                    </div>
                    <div>
                      <h3 className="font-bold text-portal-dark text-base">
                        {item.title}
                      </h3>
                      <p className="text-portal-mid text-sm mt-0.5">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Social proof callout */}
              <div className="mt-8 p-5 bg-portal-cream rounded-xl">
                <div className="flex items-center gap-1 mb-2">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      size={18}
                      className="text-yellow-500 fill-yellow-500"
                    />
                  ))}
                  <span className="ml-2 text-sm font-semibold text-portal-dark">
                    {BUSINESS.ratingLabel}/5 from {BUSINESS.reviewCount}+ reviews
                  </span>
                </div>
                <p className="text-portal-gray text-sm italic">
                  "{page.reviews[0].text}"
                </p>
                <p className="text-portal-mid text-xs mt-1">
                  - {page.reviews[0].author}
                </p>
              </div>

              {/* Link to full site */}
              <div className="mt-6 flex items-center gap-4 text-sm">
                <a
                  href={`${BUSINESS.url}/reviews`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-portal-accent font-semibold no-underline hover:text-portal-accent-dark transition-colors"
                >
                  See all {BUSINESS.reviewCount}+ reviews
                  <ExternalLink size={14} />
                </a>
                <a
                  href={BUSINESS.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-portal-mid no-underline hover:text-portal-dark transition-colors"
                >
                  Visit our website
                  <ExternalLink size={14} />
                </a>
              </div>
            </div>

            {/* Right: Form */}
            <div>
              {submitted ? (
                <div className="bg-green-50 rounded-xl p-10 text-center">
                  <CheckCircle
                    size={48}
                    className="text-green-600 mx-auto mb-4"
                  />
                  <h2 className="text-2xl font-bold text-green-800 mb-3">
                    Request Received!
                  </h2>
                  <p className="text-green-700 mb-4">
                    We'll get back to you within 24 hours. You can also
                    reach us directly:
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
                <div className="bg-white rounded-xl shadow-lg border border-portal-light p-6 sm:p-8">
                  <h2 className="text-xl font-bold text-portal-dark mb-1">
                    Get Your Free Estimate
                  </h2>
                  <p className="text-sm text-portal-mid mb-5">
                    No obligation.
                  </p>
                  <LeadForm
                    onSubmit={handleFormSubmit}
                    defaultProjectType={page.defaultProjectType}
                    submitting={submitting}
                    error={error}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Reviews */}
      <section className="py-12 sm:py-16 bg-portal-cream">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <h2 className="text-2xl sm:text-3xl font-bold text-portal-dark text-center mb-8">
            What Seattle Homeowners Say
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {gridReviews.map((review, i) => (
              <div
                key={i}
                className="bg-white rounded-xl p-6 shadow-sm border border-portal-light"
              >
                <div className="flex gap-0.5 mb-3">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      size={16}
                      className="text-yellow-500 fill-yellow-500"
                    />
                  ))}
                </div>
                <p className="text-portal-gray text-sm leading-relaxed mb-3">
                  "{review.text}"
                </p>
                <p className="text-portal-dark font-semibold text-sm">
                  {review.author}
                </p>
              </div>
            ))}
          </div>
          {extraReviews.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
              {extraReviews.map((review, i) => (
                <div
                  key={i}
                  className="bg-white rounded-xl p-6 shadow-sm border border-portal-light"
                >
                  <div className="flex gap-0.5 mb-3">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        size={16}
                        className="text-yellow-500 fill-yellow-500"
                      />
                    ))}
                  </div>
                  <p className="text-portal-gray text-sm leading-relaxed mb-3">
                    "{review.text}"
                  </p>
                  <p className="text-portal-dark font-semibold text-sm">
                    {review.author}
                  </p>
                </div>
              ))}
            </div>
          )}
          <div className="text-center mt-6">
            <a
              href={`${BUSINESS.url}/reviews`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-portal-accent font-semibold text-sm no-underline hover:text-portal-accent-dark transition-colors"
            >
              See all {BUSINESS.reviewCount}+ reviews
              <ExternalLink size={14} />
            </a>
          </div>
        </div>
      </section>

      {/* Gallery */}
      <section className="py-12 sm:py-16">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <h2 className="text-2xl sm:text-3xl font-bold text-portal-dark text-center mb-8">
            {page.galleryTitle}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {page.galleryImages.map((img, i) => (
              <div
                key={i}
                className="aspect-square rounded-lg overflow-hidden"
              >
                <img
                  src={img}
                  alt={`${page.headline} project ${i + 1}`}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-12 sm:py-16 bg-portal-dark text-white">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
          <h2 className="text-2xl sm:text-3xl font-bold mb-4">
            Ready to Get Started?
          </h2>
          <p className="text-white/80 mb-6 text-lg">
            Call us directly or{" "}
            <a
              href="#estimate-form"
              className="text-portal-accent underline hover:text-white transition-colors"
            >
              request an estimate online
            </a>
            .
          </p>
          <a
            href={BUSINESS.phoneHref}
            className="inline-flex items-center gap-2 px-8 py-4 bg-portal-accent text-white font-bold text-lg rounded-lg no-underline hover:bg-portal-accent-dark transition-colors"
          >
            <Phone size={20} />
            Call {BUSINESS.phone}
          </a>
          <p className="text-white/50 text-sm mt-4">
            Portal | Licensed & Insured | {BUSINESS.license} | Seattle, WA
          </p>
        </div>
      </section>
      <ContactBar page="landing" />
    </>
  );
}
