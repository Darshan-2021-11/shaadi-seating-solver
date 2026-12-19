import { useId, useMemo, useRef, useState } from "react";
import type { GuestView } from "../api/types";
import { filterGuests } from "./guestFilter";
import Popover from "./Popover";
import "./GuestPicker.css";

const MAX_SHOWN = 50;

interface Props {
  label: string;
  guests: GuestView[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}

export default function GuestPicker({ label, guests, value, onChange, disabled }: Props) {
  const uid = useId();
  const inputId = `${uid}-input`;
  const listId = `${uid}-list`;
  const anchor = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const selected = guests.find((g) => g.id === value) ?? null;
  const matches = useMemo(() => filterGuests(guests, query), [guests, query]);
  const shown = matches.slice(0, MAX_SHOWN);
  const more = matches.length - shown.length;
  const activeIndex = Math.min(active, Math.max(shown.length - 1, 0));
  const optionId = (i: number) => `${uid}-opt-${i}`;

  function openList() {
    if (!open) {
      setOpen(true);
      setQuery("");
      setActive(0);
    }
  }

  function choose(g: GuestView) {
    onChange(g.id);
    setOpen(false);
    setQuery("");
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) openList();
      else setActive(Math.min(activeIndex + 1, shown.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) openList();
      else setActive(Math.max(activeIndex - 1, 0));
    } else if (e.key === "Enter") {
      if (open) {
        e.preventDefault();
        if (shown[activeIndex]) choose(shown[activeIndex]);
      }
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        setOpen(false);
        setQuery("");
      }
    }
  }

  return (
    <div className="gp">
      <label className="gp-label" htmlFor={inputId}>
        {label}
      </label>
      <div className="gp-box" ref={anchor}>
        <svg className="gp-icon" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false">
          <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M13 13l5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          id={inputId}
          className="gp-input"
          type="text"
          role="combobox"
          autoComplete="off"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={open && shown.length > 0 ? optionId(activeIndex) : undefined}
          placeholder="Search guests"
          disabled={disabled}
          value={open ? query : (selected?.name ?? "")}
          onFocus={openList}
          onClick={openList}
          onBlur={() => {
            setOpen(false);
            setQuery("");
          }}
          onChange={(e) => {
            setOpen(true);
            setQuery(e.currentTarget.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <Popover
        anchorRef={anchor}
        open={open}
        onClose={() => {
          setOpen(false);
          setQuery("");
        }}
        id={listId}
      >
        {shown.map((g, i) => (
          <div
            key={g.id}
            id={optionId(i)}
            role="option"
            aria-selected={g.id === value}
            className={`pop-option gp-option${i === activeIndex ? " is-active" : ""}`}
            onMouseEnter={() => setActive(i)}
            onClick={() => choose(g)}
          >
            <span className="pop-option-text">
              <span className="gp-name pop-option-label">{g.name}</span>
              {g.household && <span className="gp-household pop-option-hint">{g.household}</span>}
            </span>
          </div>
        ))}
        {shown.length === 0 && <div className="pop-note">No guest matches</div>}
        {more > 0 && <div className="pop-note">{`${more} more — keep typing`}</div>}
      </Popover>
    </div>
  );
}
