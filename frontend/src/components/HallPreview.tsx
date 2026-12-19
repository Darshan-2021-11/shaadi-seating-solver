import type { NewTable, TableView } from "../api/types";

type Props = {
  tables: NewTable[] | TableView[];
  /** T09: when given, warm and neutral tiles become buttons that toggle the heater. */
  onToggleWarmth?: (tableId: string) => void;
};

function Icons({ t }: { t: NewTable | TableView }) {
  return (
    <>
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
    </>
  );
}

export default function HallPreview({ tables, onToggleWarmth }: Props) {
  return (
    <ul className="hall-preview" aria-label="Hall preview">
      {tables.map((t) => {
        const id = "id" in t ? t.id : null;
        const toggle = onToggleWarmth && id !== null && t.warmth !== "draughty";
        return (
          <li key={t.label} className={`table-tile warmth-${t.warmth}`}>
            {toggle ? (
              <button
                type="button"
                className="table-tile-btn"
                aria-label={`Turn heater ${t.warmth === "warm" ? "off" : "on"} at ${t.label}`}
                onClick={() => onToggleWarmth(id)}
              >
                <Icons t={t} />
              </button>
            ) : (
              <Icons t={t} />
            )}
          </li>
        );
      })}
    </ul>
  );
}
