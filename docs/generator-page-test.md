# Ad page test: the Concrete Generator at the top

Question: when someone comes from an ad, does "add a photo and see it in new concrete" get more of them to do something than the page we have today?

- **Version A (`control`):** the ad page as it is.
- **Version B (`generator`):** the same page, with the top photo swapped for a box that takes a photo of the visitor's own concrete. The estimate form, the phone number, the reviews and everything else stay.

## Who is in it

- People who came from a paid ad, on `/lp/driveways`, `/lp/patios`, `/lp/stairs`, `/lp/retaining-walls` and `/lp/repair`. Half see each version, and a person keeps the same one.
- `/lp/estimate` is left out. Another ad test measures that page until February 22, 2027.
- Someone sent by a Generator ad (`?gen=1` on the address) always gets version B, because the ad promised it. They are not in the page test. The ads are compared on their own.
- Everyone else sees version A and is not counted.

The rules are in `src/lib/page-test.ts`. The PostHog flag is `lp-generator-hero`. Until the experiment is launched in PostHog the flag is off, so every visitor sees version A and nobody is counted.

If PostHog has not answered in a second and a half, the visitor sees version A and is not counted.

## See version B without being counted

Open any of the five pages with `?gen=1`, for example `/lp/driveways?gen=1`. This works on the live site and on a Netlify preview. PostHog never runs on a preview.

Adding a photo there opens the Generator with the photo filled in. Nothing is uploaded until a name and number are sent. On the live site that emails Chris a lead and buys an AI picture, so do not send one there as a test.

## What counts

| Step | Events |
| --- | --- |
| Took a first step | `estimate_first_input`, `phone_tap`, `contact_tap` with method `text`, `generator_photo_picked`, `lead_submitted` |
| Left a name and number | `lead_submitted` (any form) |
| Asked for an estimate | `lead_submitted` from the estimate or contact form, `phone_tap`, `driveway_generator_estimate` |

`generator_photo_picked` is new. It fires when a photo is chosen on the ad page and carries the page and the job type, never the photo or anything about the person.

## Pictures

The box shows no AI picture. Ad pages carry real Portal job photos only. The AI examples stay on the Generator page, beside the words "AI concepts".

## End the test

- **B wins:** make `GeneratorHero` the default for the five pages in `LandingPage.tsx`, then delete `page-test.ts` and the flag.
- **A stays:** if no Generator ad is running, delete `GeneratorHero.tsx`, `page-test.ts`, `generator-handoff.ts` and the flag.
