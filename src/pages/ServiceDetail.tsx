import { useParams, Link, Navigate } from "react-router-dom";
import { ArrowRight, AlertCircle } from "lucide-react";
import SEO from "../components/SEO";
import BeforeAfterPair from "../components/BeforeAfterPair";
import { PAGE_SEO, generateFAQSchema, generateServiceSchema } from "../data/seo";
import { SERVICES, type ServiceLink } from "../data/services";
import { BUSINESS, reviewsForService, reviewCountForService } from "../data/content";
import { resolveLandingReview } from "../data/landing-pages";
import { PHOTOS, photoText, sizedPhoto } from "../data/photos";

function TextLinks({ links }: { links: ServiceLink[] }) {
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-1 list-none p-0 m-0">
      {links.map((link) => (
        <li key={link.to}>
          <Link
            to={link.to}
            className="inline-flex items-center gap-2 py-1.5 text-portal-accent font-semibold no-underline hover:text-portal-accent-dark transition-colors"
          >
            {link.label}
            <ArrowRight size={16} className="shrink-0" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** A gallery photo. Described photos show their caption and load a phone-sized copy. */
function GalleryPhoto({ src, fallbackAlt }: { src: string; fallbackAlt: string }) {
  const photo = PHOTOS[src];
  return (
    <figure className="m-0">
      <div className="aspect-[4/3] rounded-xl overflow-hidden">
        <img
          src={photo ? sizedPhoto(src, 1280) : src}
          srcSet={photo && `${sizedPhoto(src, 640)} 640w, ${sizedPhoto(src, 1280)} 1280w`}
          sizes={photo && "(min-width: 768px) 360px, 50vw"}
          alt={photoText(src, fallbackAlt)}
          loading="lazy"
          style={photo?.focus ? { objectPosition: photo.focus } : undefined}
          className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
        />
      </div>
      {photo && (
        <figcaption className="mt-2 text-sm text-portal-mid text-balance">
          {photo.text}
        </figcaption>
      )}
    </figure>
  );
}

export default function ServiceDetail() {
  const { slug } = useParams<{ slug: string }>();
  const service = SERVICES.find((s) => s.slug === slug);

  if (!service || !slug) {
    return <Navigate to="/services" replace />;
  }

  const seo = PAGE_SEO[slug] || PAGE_SEO.services;
  const heading = service.heading || service.title;
  const serviceReviews: { text: string; author: string; source?: string }[] = service.reviews
    ? service.reviews.map(resolveLandingReview).filter((r) => r !== null)
    : [...reviewsForService(slug)];
  const mentions = reviewCountForService(slug);
  const heroPhoto = PHOTOS[service.heroImage];
  const galleryGroups = service.galleryGroups || [
    { title: "", images: service.galleryImages },
  ];

  return (
    <>
      <SEO
        seo={seo}
        schema={[
          generateServiceSchema(service),
          ...(service.faqs ? [generateFAQSchema(service.faqs)] : []),
        ]}
      />

      {/* Hero */}
      <section className="relative pt-20">
        <div className="h-72 sm:h-auto sm:aspect-[4/1] relative overflow-hidden">
          <img
            src={service.heroImage}
            srcSet={
              heroPhoto &&
              `${sizedPhoto(service.heroImage, 640)} 640w, ${sizedPhoto(service.heroImage, 1280)} 1280w, ${service.heroImage} 1600w`
            }
            sizes={heroPhoto && "100vw"}
            alt={photoText(service.heroImage, service.title)}
            style={service.heroFocus ? { objectPosition: service.heroFocus } : undefined}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-portal-dark/80 via-portal-dark/30 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 pb-10 sm:pb-16">
              <h1 className="text-3xl sm:text-5xl font-extrabold text-white text-balance">
                {heading}
              </h1>
            </div>
          </div>
        </div>
      </section>

      {/* Content */}
      <section className="py-16 sm:py-24">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          <p className="text-lg text-portal-mid leading-relaxed mb-10">
            {service.intro}
          </p>

          {/* Highlight / benefit panel */}
          {service.highlight && (
            <div
              className={`mb-12 rounded-xl overflow-hidden bg-portal-cream border border-portal-light grid grid-cols-1 ${
                service.highlight.image ? "md:grid-cols-2" : ""
              }`}
            >
              {service.highlight.image && (
                <div className="aspect-[4/3] md:aspect-auto md:h-full">
                  <img
                    src={service.highlight.image}
                    alt={service.highlight.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="p-6 sm:p-8 flex flex-col justify-center">
                <h2 className="text-2xl font-bold text-portal-dark mb-3">
                  {service.highlight.title}
                </h2>
                <p className="text-portal-mid leading-relaxed">
                  {service.highlight.body}
                </p>
              </div>
            </div>
          )}

          {/* Services List */}
          <div className="mb-10">
            <h2 className="text-2xl font-bold text-portal-dark mb-5">
              Services
            </h2>
            <ul className="space-y-3">
              {service.services.map((s) => (
                <li
                  key={s}
                  className="flex items-center gap-3 text-portal-gray"
                >
                  <span className="w-2 h-2 rounded-full bg-portal-accent shrink-0" />
                  {s}
                </li>
              ))}
            </ul>
          </div>

          {/* Sections: one job or question each, in plain headed blocks */}
          {service.sections?.map((section) => (
            <div key={section.title} className="mb-10">
              <h2 className="text-2xl font-bold text-portal-dark mb-4 text-balance">
                {section.title}
              </h2>
              {section.options && (
                <dl className="border-t border-portal-warm mb-4">
                  {section.options.map((option) => (
                    <div
                      key={option.name}
                      className="py-4 border-b border-portal-warm sm:flex sm:gap-6"
                    >
                      <dt className="font-bold text-portal-dark sm:w-32 shrink-0">
                        {option.name}
                      </dt>
                      <dd className="m-0 text-portal-gray leading-relaxed">
                        {option.text}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              {section.paragraphs?.map((p) => (
                <p key={p} className="text-portal-gray leading-relaxed mb-3">
                  {p}
                </p>
              ))}
              {section.pair && <BeforeAfterPair pair={section.pair} className="my-6" />}
              {section.links && <TextLinks links={section.links} />}
            </div>
          ))}

          {/* Extras (finish options, etc.) */}
          {service.extras && (
            <div className="mb-10">
              <h2 className="text-2xl font-bold text-portal-dark mb-5">
                {service.extras.title}
              </h2>
              <ul className="space-y-3">
                {service.extras.items.map((item) => (
                  <li
                    key={item}
                    className="flex items-center gap-3 text-portal-gray"
                  >
                    <span className="w-2 h-2 rounded-full bg-portal-accent shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Process */}
          {service.process && (
            <div className="mb-10">
              <h2 className="text-2xl font-bold text-portal-dark mb-5">
                {service.process.title}
              </h2>
              <ol className="space-y-4">
                {service.process.steps.map((step, idx) => (
                  <li key={idx} className="flex gap-4 text-portal-gray">
                    <span className="flex-shrink-0 w-8 h-8 rounded-full bg-portal-accent text-white text-sm font-bold flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <span className="pt-1">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* Note */}
          {service.note && (
            <div className="bg-portal-cream rounded-xl p-6 flex gap-3 mb-10">
              <AlertCircle
                size={20}
                className="text-portal-accent shrink-0 mt-0.5"
              />
              <p className="text-portal-mid text-sm leading-relaxed">
                {service.note}
              </p>
            </div>
          )}

          {/* Proof for THIS service, not the company in general. An answer
              engine comparing contractors reads the driveway page and asks
              whether anyone vouches for the driveway work specifically;
              company-wide review counts do not answer that. */}
          {serviceReviews.length > 0 && (
            <div className="mb-10">
              <h2 className="text-2xl sm:text-3xl font-bold text-portal-dark mb-2">
                What customers say about our {service.shortTitle.toLowerCase()}
              </h2>
              <p className="text-portal-mid text-sm mb-6">
                {mentions} of our {BUSINESS.reviewCount}+ five-star reviews{" "}
                {service.reviewClaim || `mention ${service.shortTitle.toLowerCase()}`}.
              </p>
              <div
                className={`grid gap-4 sm:grid-cols-2 ${
                  serviceReviews.length === 4 ? "" : "lg:grid-cols-3"
                }`}
              >
                {serviceReviews.map((review) => (
                  <blockquote
                    key={review.author}
                    className="bg-portal-cream rounded-xl p-6 text-sm leading-relaxed text-portal-dark"
                  >
                    <p className="mb-4">"{review.text}"</p>
                    <footer className="text-portal-mid text-xs font-semibold not-italic">
                      {review.author}
                      {review.source && ` - ${review.source}`}
                    </footer>
                  </blockquote>
                ))}
              </div>
            </div>
          )}

          {/* The same questions go into the page's FAQ data, so the hidden data
              never says more than a visitor can read here. */}
          {service.faqs && (
            <div className="mb-10">
              <h2 className="text-2xl sm:text-3xl font-bold text-portal-dark mb-4 text-balance">
                Common questions
              </h2>
              <div className="border-t border-portal-warm">
                {service.faqs.map((faq) => (
                  <div key={faq.question} className="py-5 border-b border-portal-warm">
                    <h3 className="text-lg font-bold text-portal-dark mb-2 text-balance">
                      {faq.question}
                    </h3>
                    <p className="text-portal-gray leading-relaxed">{faq.answer}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {service.related && (
            <div className="mb-10">
              <h2 className="text-2xl font-bold text-portal-dark mb-3">
                Related work
              </h2>
              <TextLinks links={service.related} />
            </div>
          )}

          {/* Workmanship warranty. Wording is clause 9 of /terms verbatim in
              substance, so the page never promises more than the contract. */}
          <div className="border border-portal-warm rounded-xl p-6 mb-10">
            <h3 className="text-lg font-bold text-portal-dark mb-2">
              Backed by a {BUSINESS.warrantyYears}-year workmanship warranty
            </h3>
            <p className="text-portal-mid text-sm leading-relaxed">
              Portal warrants its workmanship for {BUSINESS.warrantyYears} year from
              substantial completion. Normal concrete cracking, misuse, and site
              conditions are excluded.{" "}
              <Link to="/terms" className="text-portal-accent underline">
                Read the full terms
              </Link>
              .
            </p>
          </div>

          {/* CTA */}
          <div className="bg-portal-dark rounded-xl px-4 py-8 sm:p-10 text-center">
            <h3 className="text-2xl font-bold text-white mb-3">
              Ready to get started?
            </h3>
            <p className="text-white/70 mb-6">
              Get a free estimate for your {service.shortTitle.toLowerCase()}{" "}
              project.
            </p>
            <Link
              to="/contact"
              className="inline-flex items-center gap-2 px-6 py-3 bg-portal-accent text-white font-bold rounded-lg whitespace-nowrap no-underline hover:bg-portal-accent-dark transition-colors"
            >
              Request an Estimate
              <ArrowRight size={18} />
            </Link>
          </div>
        </div>
      </section>

      {/* Gallery */}
      {service.galleryImages.length > 0 && (
        <section className="py-16 sm:py-24 bg-portal-cream">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            {service.beforeAfterImages && (
              <>
                <h2 className="text-2xl sm:text-3xl font-bold text-portal-dark mb-8">
                  Before and after
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {service.beforeAfterImages.map((pair) => (
                    <BeforeAfterPair key={pair.before} pair={pair} />
                  ))}
                </div>
              </>
            )}
            {/* The repair page's gallery photos are the "after" halves above. */}
            {slug !== "reconditioning" && (
              <>
                <h2
                  className={`text-2xl sm:text-3xl font-bold text-portal-dark text-balance ${
                    service.galleryCaption ? "mb-2" : "mb-8"
                  } ${service.beforeAfterImages ? "mt-16" : ""}`}
                >
                  {service.galleryTitle || `${service.title} gallery`}
                </h2>
                {service.galleryCaption && (
                  <p className="text-portal-mid text-sm mb-8">
                    {service.galleryCaption}
                  </p>
                )}
                {galleryGroups.map((group) => (
                  <div key={group.title} className="mb-12 last:mb-0">
                    {group.title && (
                      <h3 className="text-xl font-bold text-portal-dark mb-4 text-balance">
                        {group.title}
                      </h3>
                    )}
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-6">
                      {group.images.map((img, idx) => (
                        <GalleryPhoto
                          key={img}
                          src={img}
                          fallbackAlt={`${service.title} project ${idx + 1}`}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        </section>
      )}
    </>
  );
}
