// Carries a photo picked on an ad page over to the Concrete Generator page.
// Both pages live in the same open tab, so the file stays in memory: it is not
// uploaded, stored or put in the address until the visitor asks for the picture.

import type { JobType } from "./driveway-shared";

export type Handoff = { file: File; jobType: JobType | "" };

let waiting: Handoff | null = null;

export const setHandoff = (h: Handoff): void => {
  waiting = h;
};
export const peekHandoff = (): Handoff | null => waiting;
export const clearHandoff = (): void => {
  waiting = null;
};
