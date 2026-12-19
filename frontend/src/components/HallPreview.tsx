import Icon from "./icons";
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
        {t.warmth === "warm" && <Icon name="flame" label="warm" />}
        {t.warmth === "draughty" && <Icon name="wind" label="draughty" />}
        {t.accessible && <Icon name="wheelchair" label="wheelchair space" />}
      </span>
    </>
  );
}

export default function HallPreview({ tables, onToggleWarmth }: Props) {
  return (
    <ul className="hall-preview" aria-label="Hall preview">
      {tables.map((t) => {
        const id = "id" in t ? t.id : null;
        const toggle = onToggleWarmth && id !== null;
        return (
          <li key={t.label} className={`table-tile warmth-${t.warmth}${t.accessible ? " tile-accessible" : ""}`}>
            {toggle ? (
              <button
                type="button"
                className="table-tile-btn"
                aria-label={
                  t.warmth === "draughty" ? `Set ${t.label} to normal` : `Turn heater ${t.warmth === "warm" ? "off" : "on"} at ${t.label}`
                }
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
