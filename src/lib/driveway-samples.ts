import type { JobType } from "./driveway-shared";

/**
 * The five examples the Concrete Generator opens on, one per project type.
 *
 * Each before is a real photo. Each after is an AI edit of that same photo, so
 * it is a concept and never Portal's finished work: keep these files on this
 * page, beside the words "AI concepts", and out of the galleries, the ads and
 * the design system's photo set. See docs/driveway-generator.md.
 */
export type Sample = { jobType: JobType; before: string; after: string; thumb: string; beforeAlt: string };

const pictures = (name: string) => ({
  before: `/images/ai-concepts/${name}-before.webp`,
  after: `/images/ai-concepts/${name}-after.webp`,
  thumb: `/images/ai-concepts/${name}-thumb.webp`,
});

export const SAMPLES: readonly Sample[] = [
  { jobType: "Front steps", ...pictures("front-steps"), beforeAlt: "worn, cracked front steps beside a brick wall" },
  { jobType: "Driveway", ...pictures("driveway"), beforeAlt: "a worn driveway leading up to a garage" },
  { jobType: "Patio", ...pictures("patio"), beforeAlt: "a stained, cracked red patio beside a door" },
  { jobType: "Walkway", ...pictures("walkway"), beforeAlt: "a curved walkway with a wide crack across it" },
  { jobType: "Retaining wall", ...pictures("retaining-wall"), beforeAlt: "a stained, weathered retaining wall" },
];
