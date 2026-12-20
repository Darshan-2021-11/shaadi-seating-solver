import type { ReactNode } from "react";
import { API_MODE } from "../api";
import ActivityPanel from "./ActivityPanel";
import Icon, { type IconName } from "./icons";
import { setDemoMode, useDemoMode } from "../lib/demoMode";
import { isPast } from "../lib/dates";
import { eventHash, navigate, type Section } from "../lib/router";
import { dismissNotice, useNotice } from "../lib/notice";
import type { StoredEvent } from "../lib/storage";
import { useStoredEvents } from "../lib/useStoredEvents";
import "./Shell.css";

export interface NavItem {
  id: Section;
  label: string;
  icon: IconName;
  /** Small status text shown at the end of the row, for example "120" or "Done". */
  status?: string;
  /** Marks the status as needing attention. */
  alert?: boolean;
}

export interface ShellNav {
  eventId: string;
  name: string;
  section: Section;
  items: NavItem[];
}

function EventLink({ ev, current }: { ev: StoredEvent; current: string | null }) {
  const on = ev.eventId === current;
  return (
    <a
      className={on ? "sh-ev sh-ev-on" : "sh-ev"}
      href={eventHash(ev.eventId)}
      aria-current={on ? "true" : undefined}
      data-testid="shell-event"
    >
      <b>{ev.name}</b>
    </a>
  );
}

/** App shell (layout L2): a left sidebar with the events switcher and the section nav, and the main panel. */
export default function Shell({ nav, children }: { nav?: ShellNav; children: ReactNode }) {
  const demo = useDemoMode();
  const events = useStoredEvents();
  const notice = useNotice();
  const active = events.filter((e) => !isPast(e.endDate));
  const past = events.filter((e) => isPast(e.endDate));
  const current = nav?.eventId ?? null;
  return (
    <div className="app shell">
      {API_MODE === "fake" && <div className="banner banner-fake">FAKE API: local development only</div>}
      {API_MODE === "unconfigured" && (
        <div className="banner banner-unconfigured">API not configured: set VITE_API_BASE_URL</div>
      )}
      <aside className="sh-side">
        <div className="sh-top">
          <h1 className="sh-brand">
            <a href="#/"><img className="sh-logo" src="/favicon.svg" alt="" width="28" height="28" />Shaadi Seating Solver</a>
          </h1>
          {demo && <span className="demo-badge">Demo mode</span>}
        </div>
        <nav className="sh-events" aria-label="Events">
          {events.length > 0 && (
            <a className="sh-all" href="#/events">
              <Icon name="calendar" /> Events
            </a>
          )}
          {events.length > 0 && (
          <label className="sh-switch">
            <span className="sh-lab">Switch event</span>
            <select
              aria-label="Switch event"
              value={current ?? ""}
              onChange={(e) => navigate(e.target.value ? eventHash(e.target.value) : "#/events")}
            >
              <option value="">All events</option>
              {active.length > 0 && (
                <optgroup label="Active">
                  {active.map((e) => (
                    <option key={e.eventId} value={e.eventId}>
                      {e.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {past.length > 0 && (
                <optgroup label="Past">
                  {past.map((e) => (
                    <option key={e.eventId} value={e.eventId}>
                      {e.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          )}
          {events.length > 0 && (
          <div className="sh-list" data-testid="shell-events">
            {active.length > 0 && <span className="sh-lab">Active</span>}
            {active.map((e) => (
              <EventLink key={e.eventId} ev={e} current={current} />
            ))}
            {past.length > 0 && <span className="sh-lab">Past</span>}
            {past.map((e) => (
              <EventLink key={e.eventId} ev={e} current={current} />
            ))}
          </div>
          )}
          <a className="sh-new" href="#/new">
            <Icon name="plus" /> New event
          </a>
        </nav>
        {nav && (
          <nav className="sh-nav" aria-label="Event sections" data-testid="section-nav">
            <span className="sh-lab sh-navname">{nav.name}</span>
            <div className="sh-navrow">
              {nav.items.map((it) => (
                <a
                  key={it.id}
                  href={eventHash(nav.eventId, it.id)}
                  className={it.id === nav.section ? "sh-nv sh-nv-on" : "sh-nv"}
                  aria-current={it.id === nav.section ? "page" : undefined}
                  data-testid={`nav-${it.id}`}
                >
                  <Icon name={it.icon} />
                  <span className="sh-nv-label">{it.label}</span>
                  {it.status && <em className={it.alert ? "sh-st sh-st-alert" : "sh-st"}>{it.status}</em>}
                </a>
              ))}
            </div>
          </nav>
        )}
        <label className="demo-toggle sh-demo">
          <input type="checkbox" checked={demo} onChange={(e) => setDemoMode(e.target.checked)} />
          Show how it works (for judges)
        </label>
      </aside>
      <main className="shell-main">
        {notice && (
          <div className="sh-notice" role="status" data-testid="notice">
            <span>{notice}</span>
            <button type="button" aria-label="Dismiss notice" onClick={dismissNotice}>
              Dismiss
            </button>
          </div>
        )}
        {children}
        {demo && <ActivityPanel />}
      </main>
    </div>
  );
}
