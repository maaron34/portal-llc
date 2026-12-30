/**
 * What each service-page photo shows, in plain words.
 *
 * The same line is the photo's caption and its alt text, so write only what a
 * person can see in the picture. Never add a neighborhood, a customer, a size or
 * a finish that the photo itself does not show.
 *
 * Every photo here also needs phone-sized copies: run
 * scripts/optimize-lp-images.sh after adding one.
 */
export interface PhotoInfo {
  text: string;
  /** CSS object-position, for a photo whose subject sits off center when cropped. */
  focus?: string;
}

export const PHOTOS: Record<string, PhotoInfo> = {
  // Before and after
  "/images/before-after/before-stairs.jpeg": { text: "Front entry steps with cracked, crumbling concrete treads" },
  "/images/before-after/after-stairs.jpeg": { text: "The same front entry steps with new, smooth concrete" },
  "/images/before-after/before-stairs2.jpeg": { text: "Front steps with worn, peeling paint and chipped edges" },
  "/images/before-after/after-stairs2.jpeg": { text: "New concrete front steps and landing at a white door" },
  "/images/before-after/before-stairs4.jpeg": { text: "Long run of worn, rough concrete steps beside a white house" },
  "/images/before-after/after-stairs4.jpeg": { text: "The same run of steps with a new concrete surface" },

  // Driveways
  "/images/driveways/driveway_1_grey_garage.jpeg": { text: "New concrete driveway and apron at a detached garage" },
  "/images/driveways/driveway_2_grey_house.jpeg": { text: "New concrete driveway running from the street to a gray house" },
  "/images/driveways/driveway_3_white_garage.jpeg": { text: "Dark gray concrete driveway next to a white fence" },
  "/images/driveways/driveway_4_big_house.jpeg": { text: "New concrete driveway curving from the street to a home" },
  "/images/driveways/driveway_5_modern_garage.jpeg": { text: "Concrete driveway poured in panels beside a modern garage" },
  "/images/driveways/driveway_6_long_walk.jpeg": { text: "Long, narrow concrete driveway between a tall hedge and a house" },
  "/images/driveways/driveway_8_van.jpeg": { text: "Wide concrete driveway from the street to a wood fence" },
  "/images/driveways/wix_driveway_broom.jpeg": { text: "Long broom-finished concrete driveway along a wood fence" },
  "/images/driveways/IMG_3538.jpeg": { text: "New concrete driveway between two low walls, seen from the garage" },
  "/images/driveways/IMG_3541.jpeg": { text: "Long concrete driveway between planted banks, seen from above" },

  // Patios
  "/images/patios/patio_1_bw_chairs.jpeg": {
    text: "Concrete patio scored in large squares with an outdoor dining table",
    focus: "50% 18%",
  },
  "/images/patios/patio_2_fence.jpeg": { text: "Broom-finished concrete patio between a house and a wood fence" },
  "/images/patios/patio_3_fountain.jpeg": { text: "Concrete patio pads set in a grid around a fountain" },
  "/images/patios/patio_4_reddish.jpeg": { text: "Red colored concrete patio beside a house" },
  "/images/patios/patio_5_grey_tiles.jpeg": { text: "Curved concrete patio scored in squares behind a house" },
  "/images/patios/patio_6_big_tiles.jpeg": { text: "Broom-finished concrete patio with concrete steps up to a door" },
  "/images/patios/patio_7_overhang.jpeg": { text: "Freshly poured concrete patio under a covered porch" },
  "/images/stamped/stamped_decorative_1_speckled_curb.jpeg": { text: "Exposed aggregate concrete with a raised, rounded curb" },
  "/images/stamped/stamped_decorative_2_rainy.jpeg": { text: "Close view of textured decorative concrete in the rain" },
  "/images/stamped/stamped_decorative_3_textured.jpeg": { text: "Close view of stamped concrete with a slate texture" },
  "/images/stamped/stamped_decorative_3_textured_curb_bump.jpeg": { text: "Close view of exposed aggregate with small mixed stones" },
  "/images/stamped/stamped_decorative_4_glass_doorsjpeg.jpeg": { text: "Stamped concrete patio with two wide steps up to the doors" },
  "/images/stamped/wix_stamped_patio_1.jpeg": { text: "Stamped concrete patio in a stone pattern leading to a small building" },
  "/images/stamped/wix_stamped_patio_2.jpeg": { text: "Curved stamped concrete patio in a stone pattern below a wood deck" },

  // Steps
  "/images/walkways-stairs/walkways_stairs_1_blue_house.jpeg": { text: "New concrete steps and low walls in a backyard" },
  "/images/walkways-stairs/walkways_stairs_2_parking_lot.jpeg": { text: "New concrete steps with metal railings below a parking area" },
  "/images/walkways-stairs/walkways_stairs_4_grey_siding.jpeg": { text: "New concrete steps running down the side of a blue house" },
  "/images/walkways-stairs/walkways_stairs_6_grass_bricks.jpeg": { text: "Wide concrete steps with gravel joints up to a front door" },
  "/images/walkways-stairs/walkways_stairs_10_green_stairs.jpeg": { text: "Long run of concrete steps down the side of a green house" },
  "/images/walkways-stairs/walkways_stairs_12_night_white_housejpeg.jpeg": { text: "New concrete entry steps and landing at a white brick house" },
  "/images/walkways-stairs/walkways_stairs_13_yellow_tape.jpeg": { text: "New concrete steps and landings leading up to a house" },
  "/images/walkways-stairs/walkways_stairs_14_just_poured.jpeg": { text: "Freshly finished concrete steps between two old concrete walls" },
  // The file is a screenshot with a strip of app text along the top, so crop low.
  "/images/walkways-stairs/walkways_stairs_15_down_stairs.jpeg": {
    text: "Concrete steps and landings between low concrete walls",
    focus: "50% 80%",
  },
  "/images/walkways-stairs/walkways_stairs_16_blue_tape.jpeg": { text: "New concrete entry steps and walkway at a stone-faced house" },
  "/images/walkways-stairs/wix_pretty_stairs.jpeg": { text: "Long concrete stairway with a railing up a rockery" },
  "/images/walkways-stairs/wix_more_pretty_stairs.jpeg": { text: "Curving concrete stairway with a black railing beside a rockery" },
  "/images/walkways-stairs/wix_long_stairs.jpeg": { text: "Concrete stairway between two concrete walls" },
  "/images/walkways-stairs/wix_basement_stairs.jpeg": { text: "Concrete steps going down to a basement entry" },

  // Walkways
  "/images/walkways-stairs/walkways_stairs_3_black_tiles_rain.jpeg": { text: "Dark concrete pads leading to a modern home" },
  "/images/walkways-stairs/walkways_stairs_5_wood_walk.jpeg": { text: "Curved, textured concrete walkway up to a front porch" },
  "/images/walkways-stairs/walkways_stairs_7_grass_winding.jpeg": { text: "Winding concrete front walkway across a lawn" },
  "/images/walkways-stairs/walkways_stairs_8_tiny_sauna.jpeg": { text: "Concrete pad walkway edged with river rock, leading to a sauna", focus: "50% 70%" },
  "/images/walkways-stairs/walkways_stairs_9_garden_blocks.jpeg": { text: "Square concrete blocks set among garden plants" },
  "/images/walkways-stairs/walkways_stairs_11_grass_backyard_walk.jpeg": { text: "Concrete garden walkway and steps through a backyard lawn" },
  "/images/walkways-stairs/wix_overlay_walkway.jpeg": { text: "Concrete walkway and steps along the side of a house" },
};

/** The photo's own description, or the fallback for a photo not described yet. */
export function photoText(src: string, fallback: string): string {
  return PHOTOS[src]?.text ?? fallback;
}

/** Phone-sized copy made by scripts/optimize-lp-images.sh. */
export function sizedPhoto(src: string, width: 640 | 1280): string {
  const base = src
    .replace(/^\/images\//, "")
    .replace(/\.(jpe?g|png)$/i, "")
    .replace(/\//g, "-");
  return `/images/lp/${base}-${width}.webp`;
}
