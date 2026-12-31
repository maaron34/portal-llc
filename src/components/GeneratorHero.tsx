import { useState, type ChangeEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import GeneratorRobot from "./GeneratorRobot";
import { track } from "../lib/analytics";
import { GENERATOR_PATH, type JobType } from "../lib/driveway-shared";
import { setHandoff } from "../lib/generator-handoff";

/**
 * Version B of the ad page test (lib/page-test.ts): a box that takes a photo of
 * the visitor's own concrete, in the place of the top photo.
 *
 * It shows no AI picture. The ad pages carry real job photos only, so the AI
 * examples stay on the Generator page, beside their label.
 */

type Words = { heading: string; line: string; jobType: JobType | "" };

const WORDS: Record<string, Words> = {
  driveways: {
    heading: "See your new driveway\u00A0first",
    line: "Add a photo of your driveway. AI shows it in new concrete in about a\u00A0minute.",
    jobType: "Driveway",
  },
  patios: {
    heading: "See your new patio\u00A0first",
    line: "Add a photo of your patio. AI shows it in new concrete in about a\u00A0minute.",
    jobType: "Patio",
  },
  stairs: {
    heading: "See your new steps\u00A0first",
    line: "Add a photo of your steps or walkway. AI shows them in new concrete in about a\u00A0minute.",
    // Steps or a walkway: the visitor says which on the next screen.
    jobType: "",
  },
  "retaining-walls": {
    heading: "See your new wall\u00A0first",
    line: "Add a photo of your wall. AI shows it in new concrete in about a\u00A0minute.",
    jobType: "Retaining wall",
  },
  repair: {
    heading: "See it in new\u00A0concrete",
    line: "Add a photo of your old concrete. AI shows it replaced in about a\u00A0minute.",
    jobType: "",
  },
};

export default function GeneratorHero({ page }: { page: string }) {
  const navigate = useNavigate();
  const [opening, setOpening] = useState(false);
  const words = WORDS[page] ?? WORDS.repair;

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOpening(true);
    track("generator_photo_picked", { page, job_type: words.jobType || undefined });
    setHandoff({ file, jobType: words.jobType });
    navigate(GENERATOR_PATH);
  };

  return (
    <section aria-labelledby="generator-hero-heading" className="rounded-xl bg-portal-charcoal p-5 text-white sm:p-6">
      <div className="flex items-center gap-4">
        <div className="w-20 shrink-0 sm:w-24" aria-hidden="true">
          <GeneratorRobot />
        </div>
        <div>
          <h2 id="generator-hero-heading" className="m-0 text-xl font-bold leading-tight sm:text-2xl">
            {words.heading}
          </h2>
          <p className="mb-0 mt-1.5 text-base leading-snug text-portal-warm">{words.line}</p>
        </div>
      </div>
      <label className="relative mt-4 flex cursor-pointer items-center justify-center rounded-lg bg-portal-accent px-6 py-4 text-lg font-bold text-white transition-colors focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-white hover:bg-portal-accent-dark">
        <input
          type="file"
          accept="image/*"
          disabled={opening}
          onChange={pick}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
        {opening ? "Opening your photo" : "Add a photo"}
      </label>
      <p className="mb-0 mt-3 text-center text-sm text-portal-warm">
        Free. We ask for your name and mobile number to make the{"\u00A0"}picture. It is an AI concept, and your estimate comes from our{"\u00A0"}crew.
      </p>
      <p className="mb-0 mt-2 text-center text-sm">
        <Link to={GENERATOR_PATH} className="font-semibold text-white underline">
          See example pictures
        </Link>
      </p>
    </section>
  );
}
