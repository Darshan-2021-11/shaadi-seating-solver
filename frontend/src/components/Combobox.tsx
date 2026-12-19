import { useId, useMemo, useRef, useState } from "react";
import Icon from "./icons";
import Popover from "./Popover";
import type { SelectOption } from "./Select";
import "./Popover.css";

interface Props {
  label: string;
  /** The text in the field. It is always the value: an existing option's label, or a new name. */
  value: string;
  options: SelectOption[];
  onChange: (text: string, picked: SelectOption | null) => void;
  /** Noun used in the create row, e.g. "household" gives: Add new household "X". */
  noun: string;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
}

const MAX_SHOWN = 50;

type Row = { kind: "option"; option: SelectOption } | { kind: "create"; text: string };

/** Themed type-to-filter picker that can also create a new entry (Creatable). */
export default function Combobox({ label, value, options, onChange, noun, placeholder, maxLength, disabled }: Props) {
  const uid = useId();
  const inputId = `${uid}-input`;
  const listId = `${uid}-list`;
  const rowId = (i: number) => `${uid}-opt-${i}`;
  const anchor = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const [active, setActive] = useState(0);

  const query = typed ? value.trim().toLowerCase() : "";
  const rows = useMemo<Row[]>(() => {
    const matches = options.filter((o) => query === "" || o.label.toLowerCase().includes(query)).slice(0, MAX_SHOWN);
    const out: Row[] = matches.map((option) => ({ kind: "option", option }));
    const text = value.trim();
    if (text !== "" && !options.some((o) => o.label.toLowerCase() === text.toLowerCase())) {
      out.push({ kind: "create", text });
    }
    return out;
  }, [options, query, value]);
  const activeIndex = Math.min(active, Math.max(rows.length - 1, 0));

  function openList() {
    if (disabled || open) return;
    setTyped(false);
    setActive(0);
    setOpen(true);
  }

  function choose(row: Row) {
    if (row.kind === "option") onChange(row.option.label, row.option);
    else onChange(row.text, null);
    setOpen(false);
    setTyped(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) openList();
      else setActive(Math.min(activeIndex + 1, rows.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) openList();
      else setActive(Math.max(activeIndex - 1, 0));
    } else if (e.key === "Enter") {
      if (open && rows[activeIndex]) {
        e.preventDefault();
        choose(rows[activeIndex]);
      }
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        setOpen(false);
      }
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div className="ui-field">
      <label className="ui-label" htmlFor={inputId}>
        {label}
      </label>
      <div className="ui-control" ref={anchor}>
        <input
          id={inputId}
          className="ui-input"
          type="text"
          role="combobox"
          autoComplete="off"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={open && rows.length > 0 ? rowId(activeIndex) : undefined}
          placeholder={placeholder}
          maxLength={maxLength}
          disabled={disabled}
          value={value}
          onFocus={openList}
          onClick={openList}
          onBlur={() => setOpen(false)}
          onChange={(e) => {
            setOpen(true);
            setTyped(true);
            setActive(0);
            onChange(e.currentTarget.value, null);
          }}
          onKeyDown={onKeyDown}
        />
        <Icon name="chevron" className="ui-chevron" />
      </div>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} id={listId}>
        {rows.map((row, i) => (
          <div
            key={row.kind === "option" ? `o:${row.option.value}` : "create"}
            id={rowId(i)}
            role="option"
            aria-selected={row.kind === "option" && row.option.label === value}
            className={`pop-option${i === activeIndex ? " is-active" : ""}${row.kind === "create" ? " is-create" : ""}`}
            onMouseEnter={() => setActive(i)}
            onClick={() => choose(row)}
          >
            {row.kind === "option" ? (
              <span className="pop-option-text">
                <span className="pop-option-label">{row.option.label}</span>
                {row.option.hint && <span className="pop-option-hint">{row.option.hint}</span>}
              </span>
            ) : (
              <>
                <span className="pop-option-label">{`Add new ${noun} "${row.text}"`}</span>
                <Icon name="plus" />
              </>
            )}
          </div>
        ))}
        {rows.length === 0 && <div className="pop-note">{`No ${noun} yet. Type to add one.`}</div>}
      </Popover>
    </div>
  );
}
