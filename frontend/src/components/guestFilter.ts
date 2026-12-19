import type { GuestView } from "../api/types";

export function filterGuests(guests: GuestView[], query: string): GuestView[] {
  const q = query.trim().toLowerCase();
  if (q === "") return guests;
  return guests.filter((g) =>
    [g.name, g.household, g.group].some((v) => v !== null && v.toLowerCase().includes(q)),
  );
}
