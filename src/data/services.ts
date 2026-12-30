import type { LandingReviewRef } from "./landing-pages";

export interface ServiceLink {
  to: string;
  label: string;
}

export interface PhotoPair {
  before: string;
  after: string;
}

/** One headed block of copy on a service page. */
export interface ServiceSection {
  title: string;
  paragraphs?: string[];
  /** Short labeled choices, such as repair / resurface / replace. */
  options?: { name: string; text: string }[];
  pair?: PhotoPair;
  links?: ServiceLink[];
}

export interface Service {
  slug: string;
  title: string;
  shortTitle: string;
  /** Page heading. Falls back to title. */
  heading?: string;
  heroImage: string;
  heroFocus?: string;
  intro: string;
  services: string[];
  sections?: ServiceSection[];
  extras?: { title: string; items: string[] };
  process?: { title: string; steps: string[] };
  note?: string;
  /** Finishes "N of our reviews ...". Falls back to "mention <shortTitle>". */
  reviewClaim?: string;
  /** Hand-picked reviews, by author. Falls back to the first three that match. */
  reviews?: LandingReviewRef[];
  /** Shown on the page and in the page's FAQ data. Use only facts already on the site. */
  faqs?: { question: string; answer: string }[];
  related?: ServiceLink[];
  beforeAfterImages?: PhotoPair[];
  highlight?: { title: string; body: string; image?: string };
  galleryTitle?: string;
  galleryCaption?: string;
  galleryImages: string[];
  /** Splits galleryImages under headings on the service page. */
  galleryGroups?: { title: string; images: string[] }[];
}

const LINKS = {
  repair: { to: "/services/reconditioning/", label: "Concrete repair" },
  steps: { to: "/services/concrete-steps/", label: "Concrete steps" },
  walkways: { to: "/services/walkways-stairs/", label: "Concrete walkways" },
  driveways: { to: "/services/driveways/", label: "Concrete driveways" },
  patios: { to: "/services/patios/", label: "Concrete patios" },
  walls: { to: "/services/retaining-walls/", label: "Retaining walls" },
  foundations: { to: "/services/foundation-work/", label: "Foundations" },
} satisfies Record<string, ServiceLink>;

const ENTRY_STEPS: PhotoPair = {
  before: "/images/before-after/before-stairs.jpeg",
  after: "/images/before-after/after-stairs.jpeg",
};
const FRONT_STEPS: PhotoPair = {
  before: "/images/before-after/before-stairs2.jpeg",
  after: "/images/before-after/after-stairs2.jpeg",
};
const SIDE_STEPS: PhotoPair = {
  before: "/images/before-after/before-stairs4.jpeg",
  after: "/images/before-after/after-stairs4.jpeg",
};

const PATIO_GROUPS = [
  {
    title: "Stamped and textured concrete",
    images: [
      "/images/stamped/wix_stamped_patio_2.jpeg",
      "/images/stamped/wix_stamped_patio_1.jpeg",
      "/images/stamped/stamped_decorative_4_glass_doorsjpeg.jpeg",
      "/images/stamped/stamped_decorative_3_textured.jpeg",
      "/images/stamped/stamped_decorative_2_rainy.jpeg",
    ],
  },
  {
    title: "Exposed aggregate",
    images: [
      "/images/stamped/stamped_decorative_1_speckled_curb.jpeg",
      "/images/stamped/stamped_decorative_3_textured_curb_bump.jpeg",
    ],
  },
  {
    title: "Broom finish",
    images: [
      "/images/patios/patio_2_fence.jpeg",
      "/images/patios/patio_6_big_tiles.jpeg",
    ],
  },
  {
    title: "Patios laid out in squares",
    images: [
      "/images/patios/patio_1_bw_chairs.jpeg",
      "/images/patios/patio_3_fountain.jpeg",
      "/images/patios/patio_5_grey_tiles.jpeg",
      "/images/patios/patio_4_reddish.jpeg",
      "/images/patios/patio_7_overhang.jpeg",
    ],
  },
];

const ESTIMATE_FAQ = {
  question: "How does an estimate work?",
  answer:
    "Estimates are free. It starts with a phone or video call, and photos help. We visit if the job needs it, and you get a written quote.",
};

export const SERVICES: Service[] = [
  {
    slug: "driveways",
    title: "Concrete driveways",
    shortTitle: "Driveways",
    heading: "Concrete driveways in Seattle",
    heroImage: "/images/driveways/driveway_4_big_house.jpeg",
    intro:
      "Your driveway is the first thing people see. It also takes a beating - vehicles, weather, tree roots, settling soil. We pour new concrete driveways, replace old ones and repair the ones worth saving, from demo to finish.",
    services: [
      "New driveway installation",
      "Driveway replacement",
      "Driveway extensions",
      "Driveway repair",
    ],
    sections: [
      {
        title: "Concrete driveway repair",
        paragraphs: [
          "If the slab is sound and the damage is on the surface, we can patch the cracks and resurface the worn concrete. If a section has settled, we take out that section and pour a new one.",
          "Once new concrete cures, we can use a color stain to bring it close to the older concrete beside it.",
        ],
        links: [{ ...LINKS.repair, label: "See how we do concrete repair" }],
      },
      {
        title: "Steep driveways",
        paragraphs: [
          "Sloped driveways are most of what we pour west of the bridge. We've poured driveways on slopes from 5% to 18% across Admiral, North Admiral, Genesee and Gatewood.",
          "On a slope, we grade for the rain and use a brush or broom finish that stays grippy in wet weather.",
        ],
        links: [{ to: "/concrete-contractor/west-seattle/", label: "Concrete work in West Seattle" }],
      },
    ],
    process: {
      title: "How a new driveway goes in",
      steps: [
        "Estimate - we work from photos, a video call, or a visit, and send a written quote",
        "Scheduling - we agree on a clear start date up front",
        "Demo - remove existing concrete or prep the area",
        "Base prep - grade, compact, prepare substrate",
        "Pour and finish",
        "Cure - typically 7 days before vehicle traffic",
      ],
    },
    reviews: [
      { author: "Brett." },
      { author: "Urban Storage" },
      { author: "Jennifer C." },
      { author: "Elizabeth F." },
    ],
    faqs: [
      {
        question: "Can my driveway be repaired, or does it need replacing?",
        answer:
          "If the concrete is structurally sound and the wear is on the surface, we can repair and resurface it. If the slab has settled, has open cracks, or roots have lifted it, replacement is the better call. We'll tell you which one we see.",
      },
      {
        question: "How soon can I drive on a new concrete driveway?",
        answer:
          "You can typically walk on new concrete after 24 hours and drive on a new driveway after 7 days. Full curing takes about 28 days.",
      },
      {
        question: "Do you take out the old driveway?",
        answer:
          "Yes. We handle full demolition, haul-away and disposal. Demo is included in our project quotes.",
      },
      {
        question: "Do I need a permit for a new driveway?",
        answer:
          "Most residential driveway work in Seattle doesn't require a permit. We'll let you know during the estimate if yours needs one, and we handle the coordination.",
      },
    ],
    related: [LINKS.repair, LINKS.walkways, LINKS.steps, LINKS.walls],
    galleryTitle: "Driveways we've poured",
    galleryImages: [
      "/images/driveways/driveway_1_grey_garage.jpeg",
      "/images/driveways/driveway_2_grey_house.jpeg",
      "/images/driveways/driveway_3_white_garage.jpeg",
      "/images/driveways/driveway_5_modern_garage.jpeg",
      "/images/driveways/driveway_6_long_walk.jpeg",
      "/images/driveways/driveway_8_van.jpeg",
      "/images/driveways/wix_driveway_broom.jpeg",
      "/images/driveways/IMG_3538.jpeg",
      "/images/driveways/IMG_3541.jpeg",
    ],
  },
  {
    slug: "patios",
    title: "Concrete patios",
    shortTitle: "Patios",
    heading: "Concrete patios in Seattle",
    heroImage: "/images/patios/patio_3_fountain.jpeg",
    intro:
      "A well-built patio extends your living space outdoors. We pour new concrete patios, replace old ones, and repair and resurface patios that are still sound, from a simple slab for a grill and table to a larger entertaining area.",
    services: [
      "New patio installation",
      "Patio replacement",
      "Patio repair and resurfacing",
      "Hot tub pads",
    ],
    sections: [
      {
        title: "Patio repair and resurfacing",
        paragraphs: [
          "A patio that is worn, stained or chipped on top can often keep its slab. If the concrete underneath is structurally sound, we patch the cracks, put a new broom-finished surface over it, and finish with color stain and sealer.",
          "If the slab has settled or has open cracks, we'll tell you it needs replacing.",
        ],
        links: [{ ...LINKS.repair, label: "See how we do concrete repair" }],
      },
    ],
    extras: {
      title: "Finish options",
      items: [
        "Standard broom finish",
        "Smooth trowel finish",
        "Exposed aggregate",
        "Stamped concrete",
      ],
    },
    reviews: [
      { author: "Linda M." },
      { author: "Dave T." },
      { author: "Steven T." },
      { author: "Joel O." },
    ],
    faqs: [
      {
        question: "Which finishes can I choose for a concrete patio?",
        answer:
          "Broom finish (standard, slip-resistant), smooth trowel finish, exposed aggregate, and stamped or decorative concrete. We'll help you choose the best option for your project.",
      },
      {
        question: "Can you resurface my old patio?",
        answer:
          "Yes, if the concrete is structurally sound and the wear is on the surface. If the slab has settled or has open cracks, replacement is the better call.",
      },
      {
        question: "How small a patio will you take on?",
        answer:
          "We've poured patios as small as 80 square feet, and we're happy to do small ones.",
      },
      {
        question: "Do I need a permit for a concrete patio?",
        answer:
          "Most residential patio work in Seattle doesn't require a permit. We'll let you know during the estimate if yours needs one, and we handle the coordination.",
      },
    ],
    related: [LINKS.repair, LINKS.walkways, LINKS.steps, LINKS.walls],
    galleryTitle: "Concrete patios by finish",
    galleryImages: PATIO_GROUPS.flatMap((g) => g.images),
    galleryGroups: PATIO_GROUPS,
  },
  {
    slug: "concrete-steps",
    title: "Concrete steps",
    shortTitle: "Concrete steps",
    heading: "Concrete steps in Seattle",
    heroImage: "/images/walkways-stairs/walkways_stairs_1_blue_house.jpeg",
    intro:
      "Crumbling steps are a safety hazard and an eyesore. We repair and replace concrete front steps, stoops and entry stairs across Seattle. If the concrete is still sound, we can repair and resurface it. If it isn't, we take the steps out and pour new ones.",
    services: [
      "Front step repair",
      "Front step replacement",
      "Stoop repair and replacement",
      "Entry stairs",
      "Garden and yard steps",
    ],
    sections: [
      {
        title: "Concrete step repair",
        paragraphs: [
          "We remove the damaged concrete, then patch cracks and gaps with multiple coats of polymer-modified Concrete Patch by Ardex. A new broom-finished surface goes over the top, followed by color stain and sealer.",
        ],
        pair: ENTRY_STEPS,
        links: [{ ...LINKS.repair, label: "See how we do concrete repair" }],
      },
      {
        title: "Replacing front steps, stoops and entry stairs",
        paragraphs: [
          "When steps have settled or have structural cracks, replacement is the right call. We take out the old steps, haul them away and pour new ones.",
          "Our standard broom finish is slip-resistant. If your walkway needs work too, we can do both.",
        ],
        links: [{ ...LINKS.walkways, label: "See concrete walkways" }],
      },
    ],
    reviews: [
      { author: "Joshua W." },
      { author: "Lisa M." },
      { author: "James R." },
      {
        author: "Chinmay B.",
        excerpt:
          "They rescued us from a botched concrete pour job (we were without stairs for WEEKS!) and left gleaming new stairs and a retaining wall in place of their crumbly old predecessors.",
      },
    ],
    faqs: [
      {
        question: "Should I repair or replace my concrete steps?",
        answer:
          "It depends on whether the structure underneath is sound. If the cracks are surface-deep and the steps aren't moving, we can patch and resurface them. If they are settling or have structural cracks, replacement is the right call.",
      },
      {
        question: "Do you take out the old steps?",
        answer:
          "Yes. We handle full demolition, haul-away and disposal. Demo is included in our project quotes.",
      },
      {
        question: "How soon can I walk on new concrete steps?",
        answer:
          "You can typically walk on new concrete after 24 hours. Full curing takes about 28 days.",
      },
      {
        question: "Can you pour steps in the rain?",
        answer:
          "Yes. We work year-round in Seattle. We build a temporary tent to keep rain off the concrete, and in cold snaps insulated blankets protect the cure.",
      },
    ],
    related: [LINKS.repair, LINKS.walkways, LINKS.driveways, LINKS.walls],
    beforeAfterImages: [FRONT_STEPS, SIDE_STEPS],
    galleryTitle: "Concrete steps we've built",
    galleryImages: [
      "/images/walkways-stairs/walkways_stairs_1_blue_house.jpeg",
      "/images/walkways-stairs/walkways_stairs_16_blue_tape.jpeg",
      "/images/walkways-stairs/walkways_stairs_13_yellow_tape.jpeg",
      "/images/walkways-stairs/walkways_stairs_2_parking_lot.jpeg",
      "/images/walkways-stairs/walkways_stairs_4_grey_siding.jpeg",
      "/images/walkways-stairs/walkways_stairs_6_grass_bricks.jpeg",
      "/images/walkways-stairs/walkways_stairs_12_night_white_housejpeg.jpeg",
      "/images/walkways-stairs/walkways_stairs_15_down_stairs.jpeg",
      "/images/walkways-stairs/walkways_stairs_10_green_stairs.jpeg",
      "/images/walkways-stairs/walkways_stairs_14_just_poured.jpeg",
      "/images/walkways-stairs/wix_pretty_stairs.jpeg",
      "/images/walkways-stairs/wix_more_pretty_stairs.jpeg",
      "/images/walkways-stairs/wix_long_stairs.jpeg",
      "/images/walkways-stairs/wix_basement_stairs.jpeg",
    ],
  },
  {
    slug: "walkways-stairs",
    title: "Concrete walkways",
    shortTitle: "Walkways",
    heading: "Concrete walkways in Seattle",
    heroImage: "/images/walkways-stairs/walkways_stairs_7_grass_winding.jpeg",
    intro:
      "Cracked walkways make a bad first impression. We build, replace and repair concrete walkways that hold up to Seattle's weather, from front walks to garden paths.",
    services: [
      "Front walkways",
      "Garden paths",
      "Side-yard walkways",
      "Walkway repair and resurfacing",
    ],
    sections: [
      {
        title: "Walkway repair",
        paragraphs: [
          "If the slab is structurally sound, we can patch and resurface it. If it has settled, has open cracks, or roots have lifted it, replacement is the better call.",
        ],
        links: [{ ...LINKS.repair, label: "See how we do concrete repair" }],
      },
      {
        title: "Steps, stoops and entry stairs",
        paragraphs: [
          "Many front walks end at a set of steps. We repair and replace those too.",
        ],
        links: [{ ...LINKS.steps, label: "See concrete steps" }],
      },
    ],
    reviewClaim: "mention walkways, paths or sidewalks",
    reviews: [
      { author: "Ryan B." },
      { author: "Tejus P." },
      { author: "Terri G." },
      { author: "Elizabeth M." },
    ],
    related: [LINKS.steps, LINKS.repair, LINKS.driveways, LINKS.patios],
    galleryTitle: "Concrete walkways we've built",
    galleryImages: [
      "/images/walkways-stairs/walkways_stairs_7_grass_winding.jpeg",
      "/images/walkways-stairs/walkways_stairs_8_tiny_sauna.jpeg",
      "/images/walkways-stairs/walkways_stairs_5_wood_walk.jpeg",
      "/images/walkways-stairs/walkways_stairs_11_grass_backyard_walk.jpeg",
      "/images/walkways-stairs/walkways_stairs_3_black_tiles_rain.jpeg",
      "/images/walkways-stairs/wix_overlay_walkway.jpeg",
      "/images/walkways-stairs/walkways_stairs_9_garden_blocks.jpeg",
    ],
  },
  {
    slug: "retaining-walls",
    title: "Retaining walls",
    shortTitle: "Retaining walls",
    heroImage: "/images/walls/walls_7_retaining_wall.jpeg",
    intro:
      "Seattle's hills create beautiful views - and challenging yards. Retaining walls hold back soil, prevent erosion, and create usable flat space on sloped properties.",
    services: [
      "Structural retaining walls",
      "Yard leveling",
      "Erosion control",
      "Seawall & bulkhead repair",
    ],
    extras: {
      title: "What to have ready for an estimate",
      items: [
        "The rough height and length of the wall",
        "What sits uphill of it: a lawn, a driveway, a fence or a building",
        "Whether a wall is there now, and what it is made of",
        "How the crew can reach the yard from the street",
        "A photo from each end of the wall, so we can see the slope",
      ],
    },
    note: "Walls over 4 feet typically require permits and may need engineering. We work with structural requirements and coordinate with engineers when needed.",
    galleryImages: [
      "/images/walls/walls_2_base.jpeg",
      "/images/walls/walls_3_wood_drop.jpeg",
      "/images/walls/walls_4_joes.jpeg",
      "/images/walls/walls_5_blue_slope.jpeg",
      "/images/walls/walls_6_orange_sweatshirt.jpeg",
      "/images/walls/walls_9_white_balconies.jpeg",
      "/images/walls/walls_10_step_down.jpeg",
      "/images/walls/walls_11_grass_long.jpeg",
      "/images/walls/walls_12_new_steps.jpeg",
    ],
  },
  {
    slug: "foundation-work",
    title: "Foundations",
    shortTitle: "Foundations",
    heroImage: "/images/walls/walls_2_base.jpeg",
    intro:
      "A solid foundation is everything. Whether you need repairs to an existing foundation, a new slab for an ADU, or a garage foundation, we handle the job with precision.",
    services: [
      "Foundation repairs",
      "Crack sealing",
      "ADU foundations",
      "Addition foundations",
      "Garage slabs",
    ],
    note: "We coordinate with permits and inspections as needed.",
    galleryImages: [
      "/images/walls/walls_2_base.jpeg",
      "/images/other/other_3_close_up.jpeg",
      "/images/team/team_3_job_site.jpeg",
      "/images/other/other_4_bolt.jpeg",
      "/images/team/wix_garage_pour.jpeg",
    ],
  },
  {
    slug: "reconditioning",
    title: "Concrete repair",
    shortTitle: "Concrete repair",
    heading: "Concrete repair in Seattle",
    heroImage: "/images/before-after/after-stairs2.jpeg",
    intro:
      "We repair cracked, chipped and worn concrete across Seattle, including front steps, driveways, walkways and patios. If your concrete is structurally sound, we can repair or resurface it. If a section has failed, we take it out and pour a new one.",
    services: [
      "Concrete crack repair",
      "Step and stair repair",
      "Driveway and walkway repair",
      "Replacing settled or sunken sections",
      "Concrete resurfacing",
      "Color matching and staining",
      "Protective sealing",
    ],
    sections: [
      {
        title: "Concrete crack repair",
        paragraphs: [
          "We remove the damaged concrete first, then fill cracks and gaps with multiple coats of polymer-modified Concrete Patch by Ardex. This works when the cracks are surface-deep and the slab isn't moving.",
          "Cracks in a foundation are a separate job, and we do that work too.",
        ],
        links: [{ ...LINKS.foundations, label: "See foundation repair" }],
      },
      {
        title: "Concrete step repair",
        paragraphs: [
          "We patch cracked and crumbling steps, then give them a new broom-finished surface. When steps have settled or have structural cracks, we replace them.",
        ],
        pair: ENTRY_STEPS,
        links: [{ ...LINKS.steps, label: "See concrete steps" }],
      },
      {
        title: "Driveway and walkway repair",
        paragraphs: [
          "We patch and resurface worn driveways and walkways, and replace the sections that have settled. Once new concrete cures, we can use a color stain to bring it close to the older concrete beside it.",
        ],
        links: [
          { ...LINKS.driveways, label: "See concrete driveways" },
          { ...LINKS.walkways, label: "See concrete walkways" },
        ],
      },
      {
        title: "Trip hazards and uneven concrete",
        paragraphs: [
          "Uneven sidewalks and sunken walkway sections are easy to trip on. We repair the uneven spot, or take out the settled section and pour a new one.",
        ],
      },
      {
        title: "Concrete resurfacing",
        paragraphs: [
          "Resurfacing puts a new surface over concrete that is worn, stained or chipped on top and still solid underneath. It restores the look and extends the life of the concrete you have.",
        ],
        links: [{ ...LINKS.patios, label: "See concrete patios" }],
      },
      {
        title: "Repair, resurface or replace?",
        options: [
          {
            name: "Repair",
            text: "The cracks are surface-deep and the slab isn't moving.",
          },
          {
            name: "Resurface",
            text: "The top is worn, stained or chipped, and the concrete underneath is structurally sound.",
          },
          {
            name: "Replace",
            text: "The slab has settled, has open or structural cracks, or roots have lifted it.",
          },
        ],
        paragraphs: [
          "We'll always be honest about which one is right for your concrete.",
        ],
      },
    ],
    process: {
      title: "How we repair and resurface concrete",
      steps: [
        "Remove all the damaged and compromised concrete",
        "Repair cracks and gaps with multiple coats of polymer-modified Concrete Patch by Ardex",
        "Apply a broom finish overlay of polymer-modified Concrete Dressing by Ardex",
        "Finish with multiple coats of color stain and sealer",
      ],
    },
    reviewClaim: "describe concrete repair work",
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
    faqs: [
      {
        question: "Can cracked concrete be repaired?",
        answer:
          "Yes, if the cracks are surface-deep and the slab isn't moving. If the slab is settling or has structural cracks, replacement is the right call. We'll be straight with you at the estimate.",
      },
      {
        question: "Can you fix sunken or uneven concrete?",
        answer:
          "Yes. When a section has settled, we take it out and pour a new one. If water is causing the problem, we'll tell you and point you to a drainage specialist.",
      },
      {
        question: "Will the repair match my old concrete?",
        answer:
          "Closely, yes. Old concrete has a distinct color and texture from age. We can match the finish with a color stain after the new pour cures.",
      },
      ESTIMATE_FAQ,
    ],
    related: [LINKS.steps, LINKS.driveways, LINKS.walkways, LINKS.patios],
    beforeAfterImages: [FRONT_STEPS, SIDE_STEPS],
    galleryImages: [
      "/images/before-after/after-stairs.jpeg",
      "/images/before-after/after-stairs2.jpeg",
      "/images/before-after/after-stairs4.jpeg",
    ],
  },
  {
    slug: "floor-leveling",
    title: "Floor leveling",
    shortTitle: "Floor leveling",
    heroImage: "/images/team/team_3_job_site.jpeg",
    intro:
      "A flat floor is the first step to finishing your basement, and a finished basement is the most affordable way to add real living space to a Seattle home. Before LVP, tile, hardwood, or carpet goes down, the slab underneath has to be level, or you end up with cracked tile, hollow spots, squeaks, and gaps along the baseboard. We level basement and interior concrete slabs across Seattle so the finished floor sits flat and stays that way.",
    highlight: {
      title: "Finish your basement this winter, without moving out",
      body: "Basement leveling and floor prep happen entirely indoors, so we work right through Seattle's wet winter while everyone else waits for summer. And because it is interior work, you keep living in your home the whole time - no renting elsewhere, no packing up the house. It is the most overlooked way to add livable square footage to a Seattle home.",
    },
    services: [
      "Basement floor leveling",
      "Uneven and sloping slab correction",
      "Self-leveling underlayment installation",
      "Concrete grinding and high-spot removal",
      "Floor prep for LVP, tile, and hardwood",
      "Garage and shop floor leveling",
    ],
    extras: {
      title: "Why Seattle Slabs Move",
      items: [
        "Expansive clay soils that swell and shrink with the seasons",
        "High winter water tables under older basements",
        "Settling from poor original subgrade compaction",
        "Drainage problems that wash out support beneath the slab",
      ],
    },
    process: {
      title: "Our Process",
      steps: [
        "Assessment - we measure the slope and map the low and high spots",
        "Diagnose the cause - if water is moving the slab, we tell you before any leveling starts",
        "Prep and grind - remove high spots and clean the surface for a solid bond",
        "Level - pour self-leveling underlayment or patch to a flat plane",
        "Cure - most floors are ready for finished flooring within about 24 hours",
      ],
    },
    note: "The fix is not always more concrete on top. In Seattle, a moving basement slab is often a water problem. If drainage is the real cause, we will tell you honestly before any leveling starts, so you can get that fixed first and the new floor stays flat.",
    galleryTitle: "What Floor Leveling Looks Like",
    galleryImages: [
      "/images/team/wix_team_pushing.jpeg",
      "/images/team/wix_team_grinding.jpeg",
      "/images/team/team_4_backs.jpeg",
    ],
  },
];

/**
 * The company-wide service list in the hidden LocalBusiness data. It is kept
 * apart from SERVICES because every page carries it, the /lp/ ad pages included,
 * so editing a service page must not change the ad pages. index.html holds the
 * same names.
 */
export const COMPANY_SERVICE_CATALOG = [
  {
    name: "Concrete Driveways",
    description:
      "Your driveway is the first thing people see. It also takes a beating - vehicles, weather, tree roots, settling soil. When it's time for a new pour or a full replacement, we handle the job from demo to finish.",
  },
  {
    name: "Concrete Patios",
    description:
      "A well-built patio extends your living space outdoors. Whether you want a simple slab for a grill and table or a larger entertaining area, we pour patios that last.",
  },
  {
    name: "Walkways & Stairs",
    description:
      "Crumbling steps are a safety hazard and an eyesore. Cracked walkways make a bad first impression. We build and replace concrete walkways and stairs that hold up to Seattle's weather.",
  },
  {
    name: "Retaining Walls",
    description:
      "Seattle's hills create beautiful views - and challenging yards. Retaining walls hold back soil, prevent erosion, and create usable flat space on sloped properties.",
  },
  {
    name: "Foundations",
    description:
      "A solid foundation is everything. Whether you need repairs to an existing foundation, a new slab for an ADU, or a garage foundation, we handle the job with precision.",
  },
  {
    name: "Concrete Repair & Reconditioning",
    description:
      "Not every concrete surface needs to be torn out and replaced. If your existing concrete is structurally sound but looks worn, stained, or chipped, we can repair and recondition it - restoring the look and extending the life of your investment.",
  },
  {
    name: "Floor Leveling",
    description:
      "A flat floor is the first step to finishing your basement, and a finished basement is the most affordable way to add real living space to a Seattle home. Before LVP, tile, hardwood, or carpet goes down, the slab underneath has to be level, or you end up with cracked tile, hollow spots, squeaks, and gaps along the baseboard. We level basement and interior concrete slabs across Seattle so the finished floor sits flat and stays that way.",
  },
];

export const SERVICE_BRIEF = [
  {
    title: "Driveways",
    description: "New pours, replacements, extensions, and repairs.",
    slug: "driveways",
    image: "/images/driveways/driveway_4_big_house.jpeg",
  },
  {
    title: "Patios",
    description: "Backyard patios and outdoor living spaces.",
    slug: "patios",
    image: "/images/patios/patio_3_fountain.jpeg",
  },
  {
    title: "Concrete steps",
    description: "Front steps, stoops, and entry stairs, repaired or replaced.",
    slug: "concrete-steps",
    image: "/images/walkways-stairs/wix_pretty_stairs.jpeg",
  },
  {
    title: "Walkways",
    description: "Front walks, garden paths, and side yards.",
    slug: "walkways-stairs",
    image: "/images/walkways-stairs/walkways_stairs_8_tiny_sauna.jpeg",
  },
  {
    title: "Retaining walls",
    description: "Structural walls for hillsides and yard leveling.",
    slug: "retaining-walls",
    image: "/images/walls/walls_7_retaining_wall.jpeg",
  },
  {
    title: "Foundations",
    description: "Repairs, ADU foundations, and garage slabs.",
    slug: "foundation-work",
    image: "/images/walls/walls_2_base.jpeg",
  },
  {
    title: "Concrete repair",
    description: "Cracks, steps, driveways, walkways, and resurfacing.",
    slug: "reconditioning",
    image: "/images/before-after/after-stairs2.jpeg",
  },
  {
    title: "Floor leveling",
    description: "Basement and interior slab leveling for flat, lasting floors.",
    slug: "floor-leveling",
    image: "/images/team/wix_team_pushing.jpeg",
  },
];
