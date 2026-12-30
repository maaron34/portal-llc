import { BUSINESS, SERVICE_AREAS, FAQS } from "./content";
import { COMPANY_SERVICE_CATALOG, type Service } from "./services";

export interface PageSEO {
  title: string;
  description: string;
  canonical: string;
}

export const PAGE_SEO: Record<string, PageSEO> = {
  home: {
    title: "Portal | Seattle Concrete Contractor | Residential & Commercial",
    description:
      "Portal is a residential and commercial concrete contractor serving Seattle. Driveways, patios, walkways, stairs, retaining walls, foundations, and concrete repair. 100+ five-star reviews.",
    canonical: "https://buildwithportal.com/",
  },
  services: {
    title: "Concrete Services Seattle | Residential & Commercial | Portal",
    description:
      "Everything from driveway replacements to foundation repairs. One crew, start to finish. Serving Seattle neighborhoods including West Seattle, Ballard, Capitol Hill, and more.",
    canonical: "https://buildwithportal.com/services/",
  },
  driveways: {
    title: "Concrete Driveways Seattle | Replacement & Repair | Portal",
    description:
      "Concrete driveways in Seattle, including steep ones. New driveways, full replacement, extensions, and repair. 100+ five-star reviews. Free estimates.",
    canonical: "https://buildwithportal.com/services/driveways/",
  },
  patios: {
    title: "Concrete Patios Seattle | New, Repair & Resurfacing | Portal",
    description:
      "Concrete patios in Seattle: new patios, replacement, repair, and resurfacing. Broom finish, exposed aggregate, and stamped concrete. Free estimates.",
    canonical: "https://buildwithportal.com/services/patios/",
  },
  "concrete-steps": {
    title: "Concrete Steps Seattle | Repair & Replacement | Portal",
    description:
      "Concrete steps in Seattle, repaired or replaced. Front steps, stoops, and entry stairs, with before and after photos. 100+ five-star reviews. Free estimates.",
    canonical: "https://buildwithportal.com/services/concrete-steps/",
  },
  "walkways-stairs": {
    title: "Concrete Walkways Seattle | Front Walks & Garden Paths | Portal",
    description:
      "Concrete walkways in Seattle, built, replaced, and repaired. Front walks, garden paths, and side yards that hold up to Seattle's weather. Free estimates.",
    canonical: "https://buildwithportal.com/services/walkways-stairs/",
  },
  "retaining-walls": {
    title: "Retaining Walls Seattle | Concrete Retaining Wall Contractor | Portal",
    description:
      "Poured concrete retaining walls for Seattle's hillside properties. Erosion control, yard leveling, and structural walls. Permits and engineering coordinated.",
    canonical: "https://buildwithportal.com/services/retaining-walls/",
  },
  "foundation-work": {
    title: "Foundation Work Seattle | Repair & ADU Foundations | Portal",
    description:
      "Residential foundation repairs, crack sealing, ADU foundations, and garage slabs in Seattle. Licensed, bonded, insured. Free estimates.",
    canonical: "https://buildwithportal.com/services/foundation-work/",
  },
  reconditioning: {
    title: "Concrete Repair Seattle | Cracks, Steps & Driveways | Portal",
    description:
      "Concrete repair in Seattle for cracks, steps, driveways, walkways, and trip hazards, plus resurfacing for worn concrete. 100+ five-star reviews. Free estimates.",
    canonical: "https://buildwithportal.com/services/reconditioning/",
  },
  "floor-leveling": {
    title: "Floor Leveling Seattle | Basement Slab Leveling & Refinishing Prep | Portal",
    description:
      "Concrete floor leveling in Seattle. Level a basement slab to finish it and add living space: self-leveling underlayment, grinding, and floor prep for LVP, tile, and hardwood. Done in winter, no moving out. Free estimates.",
    canonical: "https://buildwithportal.com/services/floor-leveling/",
  },
  projects: {
    title: "Our Work | Concrete Projects Gallery | Portal Seattle",
    description:
      "See our completed concrete projects across Seattle. Driveways, patios, walkways, stairs, retaining walls, and more. 100+ five-star reviews.",
    canonical: "https://buildwithportal.com/projects/",
  },
  about: {
    title: "About Portal | Seattle Concrete Contractor",
    description:
      "Family-owned residential concrete contractor serving Seattle and surrounding neighborhoods. Founded by Chris Hildebrand with 35+ years in construction. Licensed, bonded, insured.",
    canonical: "https://buildwithportal.com/about/",
  },
  reviews: {
    title: "Customer Reviews | Portal Seattle Concrete Contractor",
    description:
      "Read 100+ five-star reviews from Portal customers. See why Seattle homeowners trust us for driveways, patios, walkways, retaining walls, and foundation work.",
    canonical: "https://buildwithportal.com/reviews/",
  },
  contact: {
    title: "Contact Portal | Free Concrete Estimate Seattle",
    description:
      "Request a free estimate or ask a question. We start with a phone or video call. Call (206) 829-6396 or fill out our contact form.",
    canonical: "https://buildwithportal.com/contact/",
  },
  yearRound: {
    title: "Year-Round Concrete Work in Seattle | Portal",
    description:
      "Portal pours concrete year-round in Seattle, even during rainy winters. Learn how we use tent structures and insulated blankets to deliver high-quality results in any season.",
    canonical: "https://buildwithportal.com/year-round/",
  },
};

export function generateLocalBusinessSchema() {
  return {
    "@context": "https://schema.org",
    "@type": ["HomeAndConstructionBusiness", "LocalBusiness"],
    "@id": BUSINESS.url,
    name: BUSINESS.name,
    description: PAGE_SEO.home.description,
    url: BUSINESS.url,
    telephone: BUSINESS.phone,
    email: BUSINESS.email,
    foundingDate: "2020", // Chris founded Portal ~2020 (6 yrs in business as of 2026)
    founder: {
      "@type": "Person",
      name: BUSINESS.founder,
      jobTitle: "Owner & Lead Contractor",
      description: `${BUSINESS.founderYearsExperience}+ years of construction experience. Founder of ${BUSINESS.name}, based in Seattle.`,
      worksFor: {
        "@type": "Organization",
        name: BUSINESS.name,
      },
    },
    areaServed: SERVICE_AREAS.map((area) => ({
      "@type": "City",
      name: area + ", WA",
    })),
    address: {
      "@type": "PostalAddress",
      addressLocality: BUSINESS.address.city,
      addressRegion: BUSINESS.address.state,
      addressCountry: "US",
    },
    geo: {
      "@type": "GeoCoordinates",
      // Approximate centroid of West Seattle (Portal's service base).
      // Used by Google for local-pack distance ranking + voice search.
      latitude: 47.5712,
      longitude: -122.3854,
    },
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
        opens: "07:30",
        closes: "17:00",
      },
    ],
    aggregateRating: {
      "@type": "AggregateRating",
      ratingValue: BUSINESS.rating,
      reviewCount: BUSINESS.reviewCount,
      bestRating: 5,
    },
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: "Residential Concrete Services",
      itemListElement: COMPANY_SERVICE_CATALOG.map((s) => ({
        "@type": "Offer",
        itemOffered: {
          "@type": "Service",
          name: s.name,
          description: s.description,
        },
      })),
    },
    identifier: {
      "@type": "PropertyValue",
      propertyID: "WA Contractor License",
      value: BUSINESS.license,
    },
    image: BUSINESS.url + "/images/brand/portal-logo-new.jpeg",
    sameAs: [BUSINESS.instagram, BUSINESS.facebook],
    priceRange: "$$",
  };
}

export function generateFAQSchema(faqs: readonly { question: string; answer: string }[] = FAQS) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

export function generateServiceSchema(service: Service) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: service.title,
    description: service.intro,
    provider: {
      "@type": "HomeAndConstructionBusiness",
      name: BUSINESS.name,
      url: BUSINESS.url,
    },
    areaServed: SERVICE_AREAS.map((area) => ({
      "@type": "City",
      name: area + ", WA",
    })),
    serviceType: service.title,
  };
}
