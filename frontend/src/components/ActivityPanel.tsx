import { useEffect, useState } from "react";
import { apiRegion } from "../api";
import { useActivity } from "../lib/activity";

const HIGHLIGHT_MS = 2000;

export default function ActivityPanel() {
  const entries = useActivity().slice(0, 8);
  const newest = entries[0];
  const newestKey = newest ? `${newest.at}|${newest.requestId}|${newest.path}` : null;
  const [highlightKey, setHighlightKey] = useState<string | null>(null);

  useEffect(() => {
    if (newestKey === null) return;
    // Highlight the newest row for 2 s whenever a new entry arrives.
    const on = setTimeout(() => setHighlightKey(newestKey), 0);
    const off = setTimeout(() => setHighlightKey(null), HIGHLIGHT_MS);
    return () => {
      clearTimeout(on);
      clearTimeout(off);
    };
  }, [newestKey]);

  const region = apiRegion();

  return (
    <section className="card activity-panel" aria-labelledby="activity-heading">
      <h2 id="activity-heading">AWS activity</h2>
      {entries.length === 0 ? (
        <p className="muted">No requests yet.</p>
      ) : (
        <ol className="activity-list">
          {entries.map((e, i) => (
            <li
              key={`${e.at}|${e.requestId}|${e.path}|${i}`}
              className={i === 0 && highlightKey === newestKey ? "activity-row is-new" : "activity-row"}
            >
              {`${e.method} ${e.path} · ${e.status} · ${e.ms} ms · API Gateway ${region} · req ${e.requestId ?? "-"}`}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
