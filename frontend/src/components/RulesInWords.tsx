import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api";
import type { EventView, RuleProposal } from "../api/types";
import { useDemoMode } from "../lib/demoMode";
import { getToken } from "../lib/storage";
import Icon from "./icons";
import "./RulesInWords.css";

const MAX = 500;

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<RecognitionResult> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

type RowState = { status: "idle" } | { status: "ok" } | { status: "error"; message: string };

function parseError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "AI_UNAVAILABLE" || err.status === 503) {
      return "The AI helper is unavailable right now — add rules with the pickers below.";
    }
    if (err.code === "PARSE_FAILED" || err.status === 502) {
      return "Couldn't understand that — try shorter sentences.";
    }
    if (err.code === "INVALID_TEXT") return `Write between 1 and ${MAX} characters.`;
    return err.message;
  }
  return err instanceof Error ? err.message : "Could not parse the rules";
}

export default function RulesInWords({ event, onChanged }: { event: EventView; onChanged: () => void }) {
  const demo = useDemoMode();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposals, setProposals] = useState<RuleProposal[] | null>(null);
  const [unmatched, setUnmatched] = useState<string[]>([]);
  const [checked, setChecked] = useState<boolean[]>([]);
  const [rows, setRows] = useState<RowState[]>([]);
  const [listening, setListening] = useState(false);
  const recRef = useRef<Recognition | null>(null);
  const Ctor = recognitionCtor();

  useEffect(() => () => recRef.current?.stop(), []);

  if (typeof api.parseRules !== "function" || event.features?.aiRules !== true) return null;
  const parseRules = api.parseRules.bind(api);

  function toggleMic() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (e) => {
      let finalText = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
      }
      if (finalText.trim()) {
        setText((t) => (t.trim() ? `${t.trim()} ${finalText.trim()}` : finalText.trim()).slice(0, MAX));
      }
    };
    const done = () => {
      setListening(false);
      recRef.current = null;
    };
    rec.onend = done;
    rec.onerror = done;
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      done();
    }
  }

  async function onUnderstand() {
    if (busy || text.trim() === "") return;
    setError(null);
    setBusy(true);
    try {
      const res = await parseRules(event.eventId, getToken(event.eventId) ?? "", text.trim());
      setProposals(res.proposals);
      setUnmatched(res.unmatched);
      setChecked(res.proposals.map(() => true));
      setRows(res.proposals.map(() => ({ status: "idle" })));
    } catch (err) {
      setProposals(null);
      setUnmatched([]);
      setError(parseError(err));
    } finally {
      setBusy(false);
    }
  }

  async function onAddSelected() {
    if (!proposals || adding) return;
    setAdding(true);
    const next = [...rows];
    const nextChecked = [...checked];
    for (let i = 0; i < proposals.length; i++) {
      if (!checked[i] || next[i].status === "ok") continue;
      const p = proposals[i];
      try {
        if (p.kind === "PIN") {
          if (!api.pinGuest || !p.tableId) throw new Error("Pinning guests is not available");
          await api.pinGuest(event.eventId, getToken(event.eventId) ?? "", p.guestIds[0], p.tableId);
        } else {
          await api.addConstraint(event.eventId, { kind: p.kind, guestIds: [p.guestIds[0], p.guestIds[1]] });
        }
        next[i] = { status: "ok" };
        nextChecked[i] = false;
      } catch (err) {
        next[i] = { status: "error", message: err instanceof Error ? err.message : "Could not add the rule" };
      }
      setRows([...next]);
    }
    setChecked(nextChecked);
    setAdding(false);
    onChanged();
  }

  const selected = proposals ? proposals.filter((_, i) => checked[i] && rows[i]?.status !== "ok").length : 0;

  return (
    <div className="riw" data-testid="rules-in-words">
      <label className="riw-label" htmlFor="riw-text">
        Describe rules in your words
      </label>
      <div className="riw-box">
        <textarea
          id="riw-text"
          value={text}
          maxLength={MAX}
          rows={3}
          placeholder="Keep Ramesh Mama away from Suresh Mama. Seat Dadi with Kamla's family."
          onChange={(e) => setText(e.target.value)}
        />
        {Ctor && (
          <button
            type="button"
            className={`riw-mic${listening ? " is-listening" : ""}`}
            aria-pressed={listening}
            aria-label={listening ? "Stop listening" : "Speak your rules"}
            onClick={toggleMic}
          >
            <Icon name="mic" />
          </button>
        )}
      </div>
      <div className="riw-meta">
        <span className="muted" aria-live="polite" data-testid="riw-listening">
          {listening ? "Listening…" : ""}
        </span>
        <span className="muted riw-count">
          {text.length}/{MAX}
        </span>
      </div>
      <p className="muted riw-hint">Example: Keep Ramesh Mama away from Suresh Mama. Seat Dadi with Kamla&rsquo;s family.</p>
      {demo && <p className="muted riw-caption">Parsed by Amazon Bedrock</p>}
      <button type="button" className="primary" disabled={busy || text.trim() === ""} onClick={onUnderstand}>
        {busy ? "Understanding…" : "Understand"}
      </button>
      <div aria-live="polite" className="riw-results">
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {proposals && proposals.length === 0 && unmatched.length === 0 && (
          <p className="muted">No rules found in that text.</p>
        )}
        {proposals && proposals.length > 0 && (
          <ul className="riw-list" aria-label="Proposed rules">
            {proposals.map((p, i) => {
              const row = rows[i];
              const id = `riw-p-${i}`;
              return (
                <li key={i} className={`riw-row riw-${p.kind.toLowerCase()}`}>
                  <input
                    id={id}
                    type="checkbox"
                    checked={checked[i] ?? false}
                    disabled={adding || row?.status === "ok"}
                    onChange={(e) => setChecked((c) => c.map((v, j) => (j === i ? e.target.checked : v)))}
                  />
                  <label htmlFor={id}>
                    <Icon name={p.kind === "PIN" ? "pin" : p.kind === "APART" ? "apart" : "link"} /> {p.summary}
                  </label>
                  {row?.status === "ok" && (
                    <span className="riw-ok">
                      <Icon name="check" /> Added
                    </span>
                  )}
                  {row?.status === "error" && (
                    <span className="riw-err" role="alert">
                      {row.message}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {unmatched.length > 0 && <p className="muted riw-unmatched">Couldn&apos;t match: {unmatched.join("; ")}</p>}
        {proposals && proposals.length > 0 && (
          <button type="button" className="primary" disabled={adding || selected === 0} onClick={onAddSelected}>
            {adding ? "Adding…" : "Add selected"}
          </button>
        )}
      </div>
    </div>
  );
}
