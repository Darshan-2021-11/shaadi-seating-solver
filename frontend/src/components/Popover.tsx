import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import "./Popover.css";

const GAP = 4;
const EDGE = 8;
const MAX_HEIGHT = 288;
const MIN_HEIGHT = 120;

/** Places the popover under (or, when there is no room, above) the anchor. Writes styles straight to the element. */
function place(anchor: HTMLElement, pop: HTMLElement): void {
  const r = anchor.getBoundingClientRect();
  const vh = window.innerHeight;
  const vw = window.innerWidth;
  const below = vh - r.bottom - EDGE - GAP;
  const above = r.top - EDGE - GAP;
  const flip = below < MIN_HEIGHT && above > below;
  const room = Math.max(flip ? above : below, 80);
  const width = Math.min(Math.max(r.width, 160), vw - 2 * EDGE);
  const left = Math.min(Math.max(r.left, EDGE), Math.max(vw - width - EDGE, EDGE));
  pop.style.left = `${left}px`;
  pop.style.width = `${width}px`;
  pop.style.maxHeight = `${Math.min(MAX_HEIGHT, room)}px`;
  if (flip) {
    pop.style.top = "auto";
    pop.style.bottom = `${vh - r.top + GAP}px`;
    pop.dataset.placement = "top";
  } else {
    pop.style.bottom = "auto";
    pop.style.top = `${r.bottom + GAP}px`;
    pop.dataset.placement = "bottom";
  }
}

/** A dropdown surface rendered into document.body, so no card or overflow ancestor can clip it. */
export default function Popover({
  anchorRef,
  open,
  onClose,
  id,
  role = "listbox",
  label,
  children,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  id: string;
  role?: string;
  label?: string;
  children: ReactNode;
}) {
  const popRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useLayoutEffect(() => {
    if (open && anchorRef.current && popRef.current) place(anchorRef.current, popRef.current);
  });

  useEffect(() => {
    if (!open) return;
    function reposition(e?: Event) {
      const anchor = anchorRef.current;
      const pop = popRef.current;
      if (!anchor || !pop) return;
      if (e?.target instanceof Node && pop.contains(e.target)) return;
      const r = anchor.getBoundingClientRect();
      if (e?.type === "scroll" && (r.bottom < 0 || r.top > window.innerHeight)) {
        closeRef.current();
        return;
      }
      place(anchor, pop);
    }
    function onDown(e: Event) {
      const t = e.target;
      if (!(t instanceof Node)) return;
      if (popRef.current?.contains(t) || anchorRef.current?.contains(t)) return;
      closeRef.current();
    }
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [open, anchorRef]);

  if (!open) return null;
  return createPortal(
    <div
      ref={popRef}
      id={id}
      className="pop"
      role={role}
      aria-label={label}
      data-testid="popover"
      onMouseDown={(e) => e.preventDefault()}
    >
      {children}
    </div>,
    document.body,
  );
}
