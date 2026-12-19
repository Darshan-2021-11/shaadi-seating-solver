import type { NewTable, TableView } from "../api/types";

export default function HallPreview({ tables }: { tables: NewTable[] | TableView[] }) {
  return (
    <ul className="hall-preview" aria-label="Hall preview">
      {tables.map((t) => (
        <li key={t.label} className={`table-tile warmth-${t.warmth}`}>
          <span className="table-label">{t.label}</span>
          <span className="table-capacity">{t.capacity} seats</span>
          <span className="table-icons">
            {t.warmth === "warm" && (
              <span role="img" aria-label="warm">
                🔥
              </span>
            )}
            {t.warmth === "draughty" && (
              <span role="img" aria-label="draughty">
                🌬️
              </span>
            )}
            {t.accessible && (
              <span role="img" aria-label="wheelchair space">
                ♿
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
