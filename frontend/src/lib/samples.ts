/** Read-only example events on the live stack (made by scripts/make_showcase*.py). Each entry opens the
 * read-only view page, so any visitor can see real solver results without creating an event. */
export interface SampleEvent {
  name: string;
  summary: string;
  eventId: string;
  viewToken: string;
}

export const SAMPLE_EVENTS: SampleEvent[] = [
  {
    name: "Sharma-Verma wedding",
    summary: "120 guests, 14 tables of 6 to 14 seats. Plan from 4 parallel solver runs, no rule broken.",
    eventId: "r161girdvyS0qq9o3B0scg",
    viewToken: "mWs1c0lUo7ztJg94claI_hT8mkD0aOxVqu7eQcd_DMA",
  },
  {
    name: "Late RSVP with a Chaos Cap",
    summary: "Same wedding after 4 late guests, re-seated with Chaos Cap 10: no existing guest moved.",
    eventId: "ajOLWZ-GKrNWX7OU35fhew",
    viewToken: "24eM-uSQPROOgIobVTdmUbnznRbBz-PFGFUZUcxCOuY",
  },
  {
    name: "Tight hall",
    summary: "Tables of 7 and 5, a late family of 4. Cap 0 proven impossible; with cap 10 only 2 guests moved.",
    eventId: "7NsalWW1rhOthn8KTX8hoA",
    viewToken: "hfzPYjUI1-jGUBJmRSyiE8b2imr6QZXAbdeiS19_sqc",
  },
  {
    name: "Impossible hall",
    summary: "Tables of 4 and 2, two families of 3. The solver proves no seating can meet every rule.",
    eventId: "Cb6VRHVsHqQVFartpM3Tgg",
    viewToken: "R2UFu8tSzyK1bqBkc0SavNgkOygssQWcF_7nKM8Tdxw",
  },
  {
    name: "Haldi morning",
    summary: "48 guests, 7 tables of 6 to 10 seats, keep-apart and keep-together rules. No rule broken.",
    eventId: "MyPj2GkQ0EJQKIcuXuRL-w",
    viewToken: "Gn372x9xddz43l2vEXz0UsDawsVKXce48gKEbWDBIYs",
  },
  {
    name: "Mehendi lunch",
    summary: "90 guests, 11 tables of 6 to 12 seats. A late family of 4 seated with Chaos Cap 20, no one else moved.",
    eventId: "xYX7Rz-ddfLpid_ZX8OKgg",
    viewToken: "76jApe0Jm_LgZspIIzXofc1FClLU_-KlSs2B0OY_bEc",
  },
  {
    name: "Sangeet night",
    summary: "220 guests, 23 tables of 8 to 14 seats, 16 rules. No rule broken.",
    eventId: "NyPMG4fGt-3oMolSPunRHg",
    viewToken: "oKNZsm5-I3RoNjBTMkuscDo-BfHfOjS2V67NhrqfSWI",
  },
  {
    name: "Reception, 390 guests",
    summary: "40 tables, 400 seats, 30 rules. One wheelchair rule could not be met in time; the plan says so.",
    eventId: "5HmtManRHQRYDTL8_NaZYw",
    viewToken: "Kdd6JcHgt-IAPucDbUA8OmCk8KSSoEiEi2T0o8b-ncU",
  },
];

export function sampleUrl(s: SampleEvent): string {
  return `#/v/${encodeURIComponent(s.eventId)}?t=${encodeURIComponent(s.viewToken)}`;
}
