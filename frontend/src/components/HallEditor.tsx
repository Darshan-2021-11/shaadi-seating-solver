import type { Warmth } from "../api/types";
import { DEFAULT_CAPACITY, MAX_CAPACITY, MIN_CAPACITY, newKey, nextLabel, totalSeats, type EditTable } from "../lib/hallEdit";
import Icon from "./icons";
import "./HallEditor.css";

const WARMTH: { value: Warmth; label: string }[] = [
  { value: "warm", label: "Warm" },
  { value: "neutral", label: "Normal" },
  { value: "draughty", label: "Draughty" },
];

/** F9 hall grid: one tile per table with a seat stepper, warmth control, accessible toggle and Remove. Controlled. */
export default function HallEditor({
  tables,
  onChange,
  disabled = false,
  warnings = [],
}: {
  tables: EditTable[];
  onChange: (next: EditTable[]) => void;
  disabled?: boolean;
  warnings?: string[];
}) {
  const patch = (key: string, p: Partial<EditTable>) => onChange(tables.map((t) => (t.key === key ? { ...t, ...p } : t)));
  const step = (t: EditTable, d: number) => patch(t.key, { capacity: Math.min(MAX_CAPACITY, Math.max(MIN_CAPACITY, t.capacity + d)) });
  const labelCount = (label: string) => tables.filter((t) => t.label.trim().toLowerCase() === label.trim().toLowerCase()).length;
  const seats = totalSeats(tables);
  return (
    <div className="he" data-testid="hall-editor">
      <p className="he-total" data-testid="hall-total" aria-live="polite">
        {`${tables.length} ${tables.length === 1 ? "table" : "tables"}, ${seats} seats`}
      </p>
      {warnings.map((w) => (
        <p key={w} className="he-warning" role="status" data-testid="hall-warning">
          <Icon name="pin" /> {w}
        </p>
      ))}
      <ul className="he-grid" aria-label="Tables">
        {tables.map((t, i) => {
          const name = t.label || `table ${i + 1}`;
          const dupe = t.label.trim() === "" || labelCount(t.label) > 1;
          return (
            <li key={t.key} className={`he-tile he-${t.warmth}${t.accessible ? "" : ""}`} data-testid="hall-tile">
              <div className="he-top">
                <input
                  type="text"
                  className="he-label"
                  value={t.label}
                  maxLength={20}
                  disabled={disabled}
                  aria-label={`Label of table ${i + 1}`}
                  aria-invalid={dupe}
                  onChange={(e) => patch(t.key, { label: e.target.value })}
                />
                <button
                  type="button"
                  className="he-remove"
                  disabled={disabled || tables.length <= 1}
                  aria-label={`Remove ${name}`}
                  onClick={() => onChange(tables.filter((x) => x.key !== t.key))}
                >
                  <Icon name="trash" />
                </button>
              </div>
              <div className="he-stepper" role="group" aria-label={`Seats at ${name}`}>
                <button type="button" disabled={disabled || t.capacity <= MIN_CAPACITY} aria-label={`Fewer seats at ${name}`} onClick={() => step(t, -1)}>
                  −
                </button>
                <output className="he-cap" aria-label={`${name} seats`}>
                  {t.capacity}
                </output>
                <button type="button" disabled={disabled || t.capacity >= MAX_CAPACITY} aria-label={`More seats at ${name}`} onClick={() => step(t, 1)}>
                  +
                </button>
                <span className="he-unit">seats</span>
              </div>
              <div className="he-seg" role="radiogroup" aria-label={`Warmth of ${name}`}>
                {WARMTH.map((w) => (
                  <button
                    key={w.value}
                    type="button"
                    role="radio"
                    aria-checked={t.warmth === w.value}
                    className={t.warmth === w.value ? "he-seg-on" : ""}
                    disabled={disabled}
                    aria-label={`${w.label} at ${name}`}
                    onClick={() => patch(t.key, { warmth: w.value })}
                  >
                    {w.value === "warm" && <Icon name="flame" />}
                    {w.value === "draughty" && <Icon name="wind" />}
                    <span>{w.label}</span>
                  </button>
                ))}
              </div>
              <label className={t.accessible ? "he-access is-on" : "he-access"}>
                <input
                  type="checkbox"
                  checked={t.accessible}
                  disabled={disabled}
                  aria-label={`Accessible ${name}`}
                  onChange={(e) => patch(t.key, { accessible: e.target.checked })}
                />
                <Icon name="wheelchair" /> Accessible
              </label>
            </li>
          );
        })}
        <li className="he-add-cell">
          <button
            type="button"
            className="he-add"
            disabled={disabled}
            onClick={() =>
              onChange([
                ...tables,
                { key: newKey(), label: nextLabel(tables), capacity: tables.at(-1)?.capacity ?? DEFAULT_CAPACITY, warmth: "neutral", accessible: false },
              ])
            }
          >
            <Icon name="plus" /> Add table
          </button>
        </li>
      </ul>
    </div>
  );
}
