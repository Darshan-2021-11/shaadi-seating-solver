import { useMemo, useSyncExternalStore } from "react";
import { eventsVersion, listEvents, subscribeEvents, type StoredEvent } from "./storage";

/** The local event index, re-read whenever it changes in this tab. */
export function useStoredEvents(): StoredEvent[] {
  const v = useSyncExternalStore(subscribeEvents, eventsVersion, eventsVersion);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => listEvents(), [v]);
}
