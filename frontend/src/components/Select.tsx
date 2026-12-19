import { useId, useRef, useState } from "react";
import Icon from "./icons";
import Popover from "./Popover";
import "./Popover.css";

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
}

interface Props {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

/** Themed single-choice picker (ARIA select-only combobox). The list is a portal popover, so cards cannot clip it. */
export default function Select({ label, value, options, onChange, placeholder = "Choose", disabled }: Props) {
  const uid = useId();
  const triggerId = `${uid}-trigger`;
  const listId = `${uid}-list`;
  const optId = (i: number) => `${uid}-opt-${i}`;
  const anchor = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;
  const activeIndex = Math.min(active, Math.max(options.length - 1, 0));

  function openList() {
    if (disabled || open) return;
    setActive(Math.max(selectedIndex, 0));
    setOpen(true);
  }

  function choose(o: SelectOption) {
    onChange(o.value);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!open) openList();
        else setActive(Math.min(activeIndex + 1, options.length - 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        if (!open) openList();
        else setActive(Math.max(activeIndex - 1, 0));
        break;
      case "Home":
        if (open) {
          e.preventDefault();
          setActive(0);
        }
        break;
      case "End":
        if (open) {
          e.preventDefault();
          setActive(options.length - 1);
        }
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        if (!open) openList();
        else if (options[activeIndex]) choose(options[activeIndex]);
        break;
      case "Escape":
        if (open) {
          e.preventDefault();
          setOpen(false);
        }
        break;
      case "Tab":
        setOpen(false);
        break;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const k = e.key.toLowerCase();
          const from = open ? activeIndex + 1 : 0;
          const hit = [...options.slice(from), ...options.slice(0, from)].find((o) => o.label.toLowerCase().startsWith(k));
          if (hit) {
            if (!open) setOpen(true);
            setActive(options.indexOf(hit));
          }
        }
    }
  }

  return (
    <div className="ui-field">
      <label className="ui-label" htmlFor={triggerId}>
        {label}
      </label>
      <div className="ui-control" ref={anchor}>
        <button
          id={triggerId}
          type="button"
          role="combobox"
          className="ui-trigger"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && options.length > 0 ? optId(activeIndex) : undefined}
          disabled={disabled}
          onClick={() => (open ? setOpen(false) : openList())}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        >
          <span className={selected ? "ui-value" : "ui-placeholder"}>{selected ? selected.label : placeholder}</span>
          <Icon name="chevron" className="ui-chevron" />
        </button>
      </div>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} id={listId}>
        {options.map((o, i) => (
          <div
            key={o.value}
            id={optId(i)}
            role="option"
            aria-selected={o.value === value}
            className={`pop-option${i === activeIndex ? " is-active" : ""}`}
            onMouseEnter={() => setActive(i)}
            onClick={() => choose(o)}
          >
            <span className="pop-option-text">
              <span className="pop-option-label">{o.label}</span>
              {o.hint && <span className="pop-option-hint">{o.hint}</span>}
            </span>
            {o.value === value && <Icon name="check" />}
          </div>
        ))}
        {options.length === 0 && <div className="pop-note">Nothing to choose</div>}
      </Popover>
    </div>
  );
}
