import type { PageSEO } from "./seo";
import { REVIEWS } from "./content";

/**
 * The ad landing pages (/lp/:slug). Google and ChatGPT ads point here.
 *
 * Reviews are never typed in here. Each one names its author, and the text
 * comes from REVIEWS in content.ts, so a quote on an ad page is always the
 * customer's own words. An excerpt must be one unbroken piece of the review
 * (design-system/1-voice-and-claims.md: trim only from the start or end).
 * src/data/landing-pages.test.ts fails the build's test run if one drifts.
 */

export interface LandingPhoto {
  src: string;
  alt: string;
  /** CSS object-position, for a photo whose subject sits off center when cropped. */
  focus?: string;
}

export interface LandingReviewRef {
  author: string;
  /** One unbroken piece of the review. Leave out to quote the whole review. */
  excerpt?: string;
}

export interface LandingPageData {
  slug: string;
  /** Two lines, broken by hand so neither line carries one word alone. */
  headline: string;
  subheadline: string;
  /** One strong photo, or a before and after pair shot from the same spot. */
  hero:
    | { kind: "single"; photo: LandingPhoto }
    | { kind: "pair"; before: LandingPhoto; after: LandingPhoto; caption: string };
  /** Shown inside the empty "Describe your project" box. */
  messagePrompt: string;
  /** One line under the form about which photos help Chris. */
  photoTip: string;
  galleryTitle: string;
  defaultProjectType: string;
  reviews: LandingReviewRef[];
  gallery: LandingPhoto[];
  seo: PageSEO;
}

export interface LandingReview {
  text: string;
  author: string;
}

/** The customer's own words for a ref, or null when the ref matches nothing. */
export function resolveLandingReview(ref: LandingReviewRef): LandingReview | null {
  const found = REVIEWS.find(
    (r) => r.author === ref.author && (!ref.excerpt || r.text.includes(ref.excerpt)),
  );
  if (!found) return null;
  return { text: ref.excerpt || found.text, author: found.author };
}

export function landingReviews(page: LandingPageData): LandingReview[] {
  return page.reviews
    .map(resolveLandingReview)
    .filter((r): r is LandingReview => r !== null);
}

export const LANDING_PAGES: Record<string, LandingPageData> = {
  driveways: {
    slug: "driveways",
    headline: "Driveway replacement\nin Seattle",
    subheadline:
      "We take out the old driveway and pour the new one, start to finish. Same crew every time, with owner Chris on\u00A0site.",
    hero: {
      kind: "single",
      photo: {
        src: "/images/driveways/driveway_4_big_house.jpeg",
        alt: "New concrete driveway curving from the street to a Seattle home",
      },
    },
    messagePrompt: "Rough size, slope, and what is wrong with the driveway now.",
    photoTip: "A wide photo from the street helps Chris see the slope, the garage and the curb.",
    galleryTitle: "Recent driveway\u00A0work",
    defaultProjectType: "driveway",
    reviews: [
      { author: "Mike L." },
      { author: "Sarah K." },
      { author: "Elizabeth F." },
      { author: "Jennifer C." },
    ],
    gallery: [
      { src: "/images/driveways/driveway_1_grey_garage.jpeg", alt: "New concrete driveway and apron at a detached garage" },
      { src: "/images/driveways/driveway_5_modern_garage.jpeg", alt: "Concrete driveway poured in panels beside a modern garage" },
      { src: "/images/driveways/driveway_3_white_garage.jpeg", alt: "Dark gray concrete driveway next to a white fence" },
      { src: "/images/driveways/wix_driveway_broom.jpeg", alt: "Long broom-finished concrete driveway along a wood fence" },
    ],
    seo: {
      title: "Seattle Driveway Replacement - Free Estimate | Portal",
      description:
        "New concrete driveways for Seattle homes. Owner on every job site, 100+ five-star reviews, free estimates. Call (206) 829-6396.",
      canonical: "https://buildwithportal.com/lp/driveways",
    },
  },
  patios: {
    slug: "patios",
    headline: "Concrete patios\nin Seattle",
    subheadline:
      "Custom patios poured to last, in the finish you want. Chris walks you through broom finish, exposed aggregate and stamped\u00A0options.",
    hero: {
      kind: "single",
      photo: {
        src: "/images/patios/patio_1_bw_chairs.jpeg",
        alt: "Concrete patio scored in large squares with an outdoor dining table",
        focus: "50% 18%",
      },
    },
    messagePrompt: "Rough size, the finish you have in mind, and how the crew can reach the yard.",
    photoTip: "Mention any gate or stairs between the street and your yard.",
    galleryTitle: "Recent patio\u00A0work",
    defaultProjectType: "patio",
    reviews: [
      { author: "Linda M." },
      { author: "Donna B." },
      { author: "Joel O." },
      { author: "Steven T." },
    ],
    gallery: [
      { src: "/images/patios/patio_3_fountain.jpeg", alt: "Concrete patio pads set in a grid around a fountain" },
      { src: "/images/patios/patio_7_overhang.jpeg", alt: "Freshly poured concrete patio under a covered porch" },
      { src: "/images/stamped/stamped_decorative_2_rainy.jpeg", alt: "Close view of textured decorative concrete in the rain" },
      { src: "/images/walkways-stairs/walkways_stairs_3_black_tiles_rain.jpeg", alt: "Dark concrete pads leading to a modern home" },
    ],
    seo: {
      title: "Seattle Concrete Patios - Free Estimate | Portal",
      description:
        "Custom concrete patios for Seattle homes. Broom finish, exposed aggregate, stamped options. Owner on every job, 100+ five-star reviews. Call (206) 829-6396.",
      canonical: "https://buildwithportal.com/lp/patios",
    },
  },
  stairs: {
    slug: "stairs",
    headline: "Concrete steps and\nwalkways in Seattle",
    subheadline:
      "Crumbling front steps? We replace and repair concrete stairs and walkways across\u00A0Seattle.",
    hero: {
      kind: "pair",
      before: {
        src: "/images/before-after/before-stairs.jpeg",
        alt: "Front entry steps with cracked, crumbling concrete treads",
      },
      after: {
        src: "/images/before-after/after-stairs.jpeg",
        alt: "The same front entry steps with new, smooth concrete",
      },
      caption: "The same front entry, before and after our work.",
    },
    messagePrompt: "How many steps, what is cracked or loose, and how the crew can reach them.",
    photoTip: "One photo of the whole entry and one close-up of the damage are enough to start.",
    galleryTitle: "Recent steps and walkway\u00A0work",
    defaultProjectType: "walkway-stairs",
    reviews: [
      { author: "James R." },
      { author: "Lisa M." },
      { author: "Aimee K." },
      {
        author: "Chinmay B.",
        excerpt:
          "They rescued us from a botched concrete pour job (we were without stairs for WEEKS!) and left gleaming new stairs and a retaining wall in place of their crumbly old predecessors.",
      },
    ],
    gallery: [
      { src: "/images/walkways-stairs/walkways_stairs_1_blue_house.jpeg", alt: "New concrete steps and low walls in a backyard" },
      { src: "/images/walkways-stairs/wix_pretty_stairs.jpeg", alt: "Long concrete stairway with a railing up a rockery" },
      { src: "/images/walkways-stairs/wix_overlay_walkway.jpeg", alt: "Concrete walkway and steps along the side of a house" },
      { src: "/images/before-after/after-stairs2.jpeg", alt: "New concrete front steps and landing at a white door" },
    ],
    seo: {
      title: "Seattle Concrete Stairs & Walkway Repair - Free Estimate | Portal",
      description:
        "Concrete stair replacement and walkway repair in Seattle. Fix crumbling steps before they become a hazard. 100+ five-star reviews. Call (206) 829-6396.",
      canonical: "https://buildwithportal.com/lp/stairs",
    },
  },
  estimate: {
    slug: "estimate",
    headline: "Concrete contractor\nin Seattle",
    subheadline:
      "Driveways, patios, steps, retaining walls and repairs. Tell us about your project and Chris will call you\u00A0back.",
    hero: {
      kind: "single",
      photo: {
        src: "/images/team/team_3_job_site.jpeg",
        alt: "The Portal crew pouring and finishing concrete on a job site",
      },
    },
    messagePrompt: "What you want built or fixed, and roughly how big it is.",
    photoTip: "No measurements yet? A short description is enough to start.",
    galleryTitle: "Recent\u00A0work",
    defaultProjectType: "",
    reviews: [
      {
        author: "Sarah K.",
        excerpt:
          "Portal was the most professional by far. Fair price, great communication, beautiful finished product.",
      },
      { author: "Raam W.", excerpt: "The professionalism and quality of work were top notch!" },
      { author: "Karen P." },
      { author: "Tim E." },
    ],
    gallery: [
      { src: "/images/driveways/driveway_4_big_house.jpeg", alt: "New concrete driveway curving from the street to a home" },
      { src: "/images/patios/patio_1_bw_chairs.jpeg", alt: "Concrete patio scored in large squares" },
      { src: "/images/walkways-stairs/wix_pretty_stairs.jpeg", alt: "Long concrete stairway with a railing up a rockery" },
      { src: "/images/walls/walls_7_retaining_wall.jpeg", alt: "Poured concrete retaining wall along a garden" },
    ],
    seo: {
      title: "Free Concrete Estimate Seattle | Portal",
      description:
        "Get a free concrete estimate from Portal. Driveways, patios, stairs, retaining walls, foundations. 100+ five-star reviews. Call (206) 829-6396.",
      canonical: "https://buildwithportal.com/lp/estimate",
    },
  },
  "retaining-walls": {
    slug: "retaining-walls",
    headline: "Concrete retaining\nwalls in Seattle",
    subheadline:
      "Poured concrete walls on real footings, built for Seattle slopes and wet winters. Same crew, with owner Chris on\u00A0site.",
    hero: {
      kind: "single",
      photo: {
        src: "/images/walls/walls_5_blue_slope.jpeg",
        alt: "New poured concrete retaining wall holding a sloped front yard",
      },
    },
    messagePrompt: "Rough height and length, what sits uphill, and whether there is a wall there now.",
    photoTip: "A photo from each end of the wall helps Chris see the slope.",
    galleryTitle: "Recent retaining wall\u00A0work",
    defaultProjectType: "retaining-wall",
    reviews: [
      { author: "David H." },
      { author: "Tom V." },
      { author: "Brooke C." },
      {
        author: "Jordan G.",
        excerpt:
          "Portal and its owner, Chris, did an amazing job constructing a concrete retaining wall on our property.",
      },
    ],
    gallery: [
      { src: "/images/walls/walls_7_retaining_wall.jpeg", alt: "Poured concrete retaining wall along a garden" },
      { src: "/images/walls/walls_11_grass_long.jpeg", alt: "Long low concrete wall and steps beside a lawn" },
      { src: "/images/walls/walls_10_step_down.jpeg", alt: "Concrete walls and steps stepping down a slope" },
      { src: "/images/walkways-stairs/walkways_stairs_1_blue_house.jpeg", alt: "Low concrete walls and steps in a backyard" },
    ],
    seo: {
      title: "Seattle Retaining Wall Contractor - Free Estimate | Portal",
      description:
        "Poured concrete retaining walls for Seattle homes, built on real footings. Leaning wall? 100+ five-star reviews, free estimates. Call (206) 829-6396.",
      canonical: "https://buildwithportal.com/lp/retaining-walls",
    },
  },
  repair: {
    slug: "repair",
    headline: "Concrete repair\nin Seattle",
    subheadline:
      "Cracked steps, walkways and driveways repaired and reconditioned. Chris will tell you plainly whether a repair will hold or a section needs\u00A0replacing.",
    hero: {
      kind: "pair",
      before: {
        src: "/images/before-after/before-stairs.jpeg",
        alt: "Front entry steps with cracked, crumbling concrete treads",
      },
      after: {
        src: "/images/before-after/after-stairs.jpeg",
        alt: "The same front entry steps with new, smooth concrete",
      },
      caption: "The same front entry, before and after our work.",
    },
    messagePrompt: "What is cracking, flaking or settling, and about how big the area is.",
    photoTip: "One photo of the whole area and one close-up of the damage are enough to start.",
    galleryTitle: "Recent steps and walkway\u00A0work",
    defaultProjectType: "repair",
    reviews: [
      { author: "Lisa M." },
      { author: "Elizabeth M." },
      { author: "Urban Storage" },
      {
        author: "Matt C.",
        excerpt:
          "This job was repairing a broken concrete stairway wall and refinishing the beat up steps. Both parts were done very well.",
      },
    ],
    gallery: [
      { src: "/images/before-after/after-stairs2.jpeg", alt: "New concrete front steps and landing at a white door" },
      { src: "/images/walkways-stairs/wix_overlay_walkway.jpeg", alt: "Concrete walkway and steps along the side of a house" },
      { src: "/images/walkways-stairs/wix_long_stairs.jpeg", alt: "Concrete stairway between two concrete walls" },
      { src: "/images/walkways-stairs/walkways_stairs_1_blue_house.jpeg", alt: "New concrete steps and low walls in a backyard" },
    ],
    seo: {
      title: "Seattle Concrete Repair - Free Estimate | Portal",
      description:
        "Concrete crack repair and reconditioning for Seattle steps, walkways and driveways, often far less than replacement. 100+ five-star reviews. Call (206) 829-6396.",
      canonical: "https://buildwithportal.com/lp/repair",
    },
  },
};
