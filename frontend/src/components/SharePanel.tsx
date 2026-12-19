import { useState } from "react";
import { api, ApiError } from "../api";
import { getToken } from "../lib/storage";
import Icon from "./icons";
import "./PlanEdit.css";

function shareUrl(eventId: string, viewToken: string): string {
  return `${window.location.origin}/#/v/${encodeURIComponent(eventId)}?t=${encodeURIComponent(viewToken)}`;
}

/** F4: create a read-only link. The view token is shown once and kept only in this component's state. */
export default function SharePanel({ eventId }: { eventId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);

  async function create() {
    if (!api.shareEvent) return;
    setBusy(true);
    setError(null);
    setCopied(null);
    try {
      const { viewToken } = await api.shareEvent(eventId, getToken(eventId) ?? "");
      setUrl(shareUrl(eventId, viewToken));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create the link.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied("yes");
    } catch {
      // Clipboard API blocked (permissions or an insecure origin): select the link and try the old copy command.
      const node = document.querySelector("[data-testid=share-url]");
      let ok = false;
      if (node && typeof document.execCommand === "function") {
        const range = document.createRange();
        range.selectNodeContents(node);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        try {
          ok = document.execCommand("copy");
        } catch {
          ok = false;
        }
      }
      setCopied(ok ? "yes" : "failed");
    }
  }

  return (
    <section className="card" data-testid="share-panel" aria-labelledby="share-heading">
      <h2 id="share-heading">Share</h2>
      <p className="muted">
        Anyone with this link can view the seating plan, not edit it. Creating a new link turns off the old one.
      </p>
      <div className="pe-row">
        <button type="button" className="primary" onClick={() => void create()} disabled={busy}>
          <Icon name="share" /> {url ? "Create a new link" : "Create share link"}
        </button>
      </div>
      {url && (
        <div className="share-link">
          <code data-testid="share-url">{url}</code>
          <button type="button" onClick={() => void copy()}>
            <Icon name="link" /> Copy link
          </button>
        </div>
      )}
      <p role="status" aria-live="polite" className="pe-notice">
        {copied === "yes" && "Link copied."}
        {copied === "failed" && "Could not copy. Select the link and copy it by hand."}
      </p>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </section>
  );
}
