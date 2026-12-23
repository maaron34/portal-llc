import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REVIEWS } from "./content";
import { LANDING_PAGES, landingReviews, resolveLandingReview } from "./landing-pages";

const pages = Object.values(LANDING_PAGES);
const photosOf = (p: (typeof pages)[number]) => [
  ...(p.hero.kind === "single" ? [p.hero.photo] : [p.hero.before, p.hero.after]),
  ...p.gallery,
];
const sized = (src: string, w: number) =>
  join("public/images/lp", `${src.replace(/^\/images\//, "").replace(/\.(jpe?g|png)$/i, "").replace(/\//g, "-")}-${w}.webp`);

describe("ad landing pages", () => {
  it("quotes every review in the customer's own words", () => {
    for (const page of pages) {
      for (const ref of page.reviews) {
        const review = resolveLandingReview(ref);
        expect(review, `${page.slug}: no review by ${ref.author} contains the excerpt`).not.toBeNull();
        const source = REVIEWS.find((r) => r.author === ref.author && r.text.includes(review!.text));
        expect(source, `${page.slug}: ${ref.author}`).toBeDefined();
      }
      expect(landingReviews(page)).toHaveLength(page.reviews.length);
    }
  });

  // The design system allows a trim at the start or the end, never the middle.
  // "Portal was the most professional by far." (Sarah K.) starts mid-sentence
  // and is on its approved list, so only the cut points are checked here.
  it("cuts each excerpt at a word, and ends it on a whole sentence", () => {
    for (const page of pages) {
      for (const ref of page.reviews) {
        if (!ref.excerpt) continue;
        const full = REVIEWS.find((r) => r.author === ref.author && r.text.includes(ref.excerpt!))!.text;
        const start = full.indexOf(ref.excerpt);
        expect(start === 0 || full[start - 1] === " ", `${page.slug}: ${ref.author} starts mid-word`).toBe(true);
        expect(/[.!?]$/.test(ref.excerpt), `${page.slug}: ${ref.author} ends mid-sentence`).toBe(true);
      }
    }
  });

  it("has a real photo file, a phone-sized copy and alt text for every photo", () => {
    for (const page of pages) {
      for (const photo of photosOf(page)) {
        expect(existsSync(join("public", photo.src)), photo.src).toBe(true);
        expect(existsSync(sized(photo.src, 640)), `run scripts/optimize-lp-images.sh for ${photo.src}`).toBe(true);
        expect(existsSync(sized(photo.src, 1280)), `run scripts/optimize-lp-images.sh for ${photo.src}`).toBe(true);
        expect(photo.alt.length).toBeGreaterThan(10);
      }
    }
  });

  it("never uses the stairs 3 pair (design-system/2-photography.md)", () => {
    for (const page of pages) {
      for (const photo of photosOf(page)) expect(photo.src).not.toMatch(/stairs3/);
    }
  });

  it("keeps Portal's copy rules: sentence case, no em dash, no exclamation point", () => {
    for (const page of pages) {
      for (const text of [page.headline, page.subheadline, page.messagePrompt, page.photoTip, page.galleryTitle]) {
        expect(text, page.slug).not.toMatch(/[—!]/);
      }
      expect(page.headline.split("\n"), `${page.slug}: headline is two hand-broken lines`).toHaveLength(2);
      for (const line of page.headline.split("\n")) {
        expect(line.trim().split(" ").length, `${page.slug}: "${line}" is one word alone`).toBeGreaterThan(1);
      }
      // Sentence case: after the first word, only proper nouns are capitalized.
      const rest = page.headline.split(/\s+/).slice(1);
      for (const word of rest) {
        if (/^[A-Z]/.test(word)) expect(["Seattle", "Chris", "Portal"], `${page.slug}: "${word}"`).toContain(word);
      }
    }
  });

  it("canonical matches the route", () => {
    for (const [key, page] of Object.entries(LANDING_PAGES)) {
      expect(page.slug).toBe(key);
      expect(page.seo.canonical).toBe(`https://buildwithportal.com/lp/${key}`);
    }
  });
});
