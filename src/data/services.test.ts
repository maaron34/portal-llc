import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REVIEWS, SECTION_QUOTES, reviewCountForService, reviewsForService } from "./content";
import { resolveLandingReview } from "./landing-pages";
import { PHOTOS, sizedPhoto } from "./photos";
import { PAGE_SEO } from "./seo";
import { SERVICES, SERVICE_BRIEF } from "./services";

const REWORKED = ["reconditioning", "concrete-steps", "driveways", "patios"];
const page = (slug: string) => SERVICES.find((s) => s.slug === slug)!;
const authors = (slug: string) => reviewsForService(slug, 999).map((r) => r.author).sort();

describe("which reviews count for a service", () => {
  it("repair counts the nine reviews about repair work and no foundation work", () => {
    expect(authors("reconditioning")).toEqual(
      ["Andre R.", "Asia A.", "Bob.", "Elizabeth M.", "Lisa M.", "Marilyn C.", "Mark.", "Matt C.", "Urban Storage"].sort(),
    );
  });

  it("'every step of the way' is not a review about steps", () => {
    expect(authors("concrete-steps")).not.toContain("David H.");
    expect(authors("concrete-steps")).not.toContain("Will D.");
    expect(authors("concrete-steps")).not.toContain("Chris W.");
    expect(authors("concrete-steps")).toContain("Clare C.");
    expect(authors("retaining-walls")).toContain("David H.");
  });

  it("llms.txt gives the same counts as the pages", () => {
    const llms = readFileSync("public/llms.txt", "utf-8");
    const lines: Record<string, string> = {
      driveways: "Driveways",
      "concrete-steps": "Concrete Steps",
      "walkways-stairs": "Walkways",
      reconditioning: "Concrete Repair",
      "foundation-work": "Foundation Work",
      patios: "Patios",
      "retaining-walls": "Retaining Walls",
      "floor-leveling": "Floor Leveling",
    };
    for (const [slug, label] of Object.entries(lines)) {
      expect(llms, slug).toContain(`- ${label}: ${reviewCountForService(slug)} reviews `);
    }
    for (const [, quote, author] of llms.matchAll(/review: "(.+?)" - (.+)$/gm)) {
      expect(REVIEWS.some((r) => r.author === author && r.text.includes(quote)), author).toBe(true);
    }
  });
});

/** Width and height a browser shows, after the camera's rotation flag. */
function shownSize(file: string): [number, number] {
  const b = readFileSync(file);
  if (b.toString("latin1", 8, 12) === "WEBP") {
    expect(b.toString("latin1", 12, 16), file).toBe("VP8 ");
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  }
  let turned = false;
  for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2)) {
    const marker = b[i + 1];
    if (marker === 0xe1 && b.toString("latin1", i + 4, i + 8) === "Exif") {
      const t = i + 10;
      const le = b.toString("latin1", t, t + 2) === "II";
      const u16 = (o: number) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o));
      const ifd = t + (le ? b.readUInt32LE(t + 4) : b.readUInt32BE(t + 4));
      for (let e = 0; e < u16(ifd); e++) {
        const tag = ifd + 2 + e * 12;
        if (u16(tag) === 0x0112) turned = u16(tag + 8) >= 5;
      }
    }
    if (marker >= 0xc0 && marker <= 0xc2) {
      const [h, w] = [b.readUInt16BE(i + 5), b.readUInt16BE(i + 7)];
      return turned ? [h, w] : [w, h];
    }
  }
  throw new Error(`no size in ${file}`);
}

describe("service pages", () => {
  it("phone-sized copies are not turned sideways", () => {
    for (const src of Object.keys(PHOTOS).filter((p) => /\.jpe?g$/.test(p))) {
      const [w, h] = shownSize(join("public", src));
      const [cw, ch] = shownSize(join("public", sizedPhoto(src, 640)));
      expect(cw / ch, src).toBeCloseTo(w / h, 1);
    }
  });

  it("quotes customers word for word, and only about that service", () => {
    for (const s of SERVICES) {
      for (const ref of s.reviews ?? []) {
        expect(resolveLandingReview(ref), `${s.slug}: ${ref.author}`).not.toBeNull();
        expect(authors(s.slug), `${s.slug}: ${ref.author}`).toContain(ref.author);
      }
    }
    for (const q of SECTION_QUOTES) {
      expect(REVIEWS.some((r) => r.author === q.author && r.text.includes(q.text)), q.author).toBe(true);
    }
  });

  it("each reworked page names its search and answers three to five questions", () => {
    for (const slug of REWORKED) {
      expect(page(slug).heading).toMatch(/^Concrete (repair|steps|driveways|patios) in Seattle$/);
      expect(page(slug).faqs!.length).toBeGreaterThanOrEqual(3);
      expect(page(slug).faqs!.length).toBeLessThanOrEqual(5);
    }
  });

  it("every service is in the sitemap, the search titles and the home page tiles", () => {
    const sitemap = readFileSync("public/sitemap.xml", "utf-8");
    for (const { slug } of SERVICES) {
      const url = `https://buildwithportal.com/services/${slug}/`;
      expect(sitemap).toContain(`<loc>${url}</loc>`);
      expect(PAGE_SEO[slug].canonical).toBe(url);
      expect(SERVICE_BRIEF.some((b) => b.slug === slug), slug).toBe(true);
    }
  });

  it("every described photo has its file and phone-sized copies", () => {
    for (const [src, { text }] of Object.entries(PHOTOS)) {
      expect(existsSync(join("public", src)), src).toBe(true);
      for (const w of [640, 1280] as const) {
        expect(existsSync(join("public", sizedPhoto(src, w))), `run scripts/optimize-lp-images.sh for ${src}`).toBe(true);
      }
      expect(text.length).toBeGreaterThan(10);
      expect(text).not.toMatch(/project \d|[—!]/);
    }
    for (const slug of [...REWORKED, "walkways-stairs"]) {
      const s = page(slug);
      const pairs = [...(s.beforeAfterImages ?? []), ...(s.sections ?? []).flatMap((x) => x.pair ?? [])];
      for (const src of [s.heroImage, ...s.galleryImages, ...pairs.flatMap((p) => [p.before, p.after])]) {
        expect(PHOTOS[src], `${slug}: ${src} has no description`).toBeDefined();
      }
    }
  });

  it("never uses the stairs 3 pair (design-system/2-photography.md)", () => {
    expect(JSON.stringify(SERVICES)).not.toMatch(/stairs3/);
    expect(readFileSync("src/pages/Home.tsx", "utf-8")).not.toMatch(/stairs3/);
  });

  it("keeps Portal's copy rules and never offers work Portal does not do", () => {
    for (const slug of [...REWORKED, "walkways-stairs"]) {
      // Customers may use exclamation points; Portal's own copy may not.
      const text = JSON.stringify([{ ...page(slug), reviews: [] }, PAGE_SEO[slug]]);
      expect(text, slug).not.toMatch(/[—!$]|mudjack|slab lift|lift slabs|on-site estimate/i);
    }
  });
});
