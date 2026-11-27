import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import type { Account, Api, Session } from "./api";
import { loadQuickReplies, saveQuickReplies } from "./config";
import { accountLine, lineToSend, loadHistory, remember, saveHistory, step } from "./inputLine";
import { attachTouchScroll } from "./touchScroll";

interface Props {
  api: Api;
  session: Session;
  onBack: () => void;
  /** Shows another window's terminal: the one the account switcher just opened. */
  onSwitch: (session: Session) => void;
}

/** Keys the soft keyboard has no way to type, sent as tmux key names. */
const SPECIAL_KEYS: Array<[label: string, key: string]> = [
  ["Esc", "Escape"],
  ["Tab", "Tab"],
  ["⇧Tab", "BTab"],
  ["←", "Left"],
  ["↑", "Up"],
  ["↓", "Down"],
  ["→", "Right"],
  ["^C", "C-c"],
  ["^D", "C-d"],
  ["⏎", "Enter"],
];

/**
 * xterm.js over the terminal socket: binary both ways, a JSON resize frame whenever the box changes size
 * (rotation, the soft keyboard coming up). The quick-reply bar types through the HTTP route rather than
 * the socket so a reply lands even while the socket is reconnecting, and so the server marks the window
 * `running` the same way for both.
 */
export function TerminalScreen({ api, session, onBack, onSwitch }: Props) {
  const box = useRef<HTMLDivElement | null>(null);
  const term = useRef<Terminal | null>(null);
  const [status, setStatus] = useState<"connecting" | "open" | "closed">("connecting");
  const footer = useRef<HTMLDivElement | null>(null);
  const [replies, setReplies] = useState<string[]>(loadQuickReplies);
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [bang, setBang] = useState(false);
  const [history, setHistory] = useState<string[]>(loadHistory);
  const [at, setAt] = useState(-1);
  const [error, setError] = useState("");
  const [account, setAccount] = useState(session.account);
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [switching, setSwitching] = useState(false);

  // Usage moves in minutes: ask again every minute while the terminal is open (the server caches cswap for 30 s).
  useEffect(() => {
    setAccount(session.account);
    const refresh = () =>
      void api
        .sessions()
        .then((list) => setAccount(list.find((s) => s.index === session.index)?.account))
        .catch(() => undefined);
    const timer = setInterval(refresh, 60_000);
    return () => clearInterval(timer);
  }, [api, session]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const t = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: "ui-monospace, Menlo, monospace",
      theme: { background: "#0f1115" },
      scrollback: 2000,
      allowProposedApi: true,
    });
    const fit = new FitAddon();
    t.loadAddon(fit);
    t.open(el);
    fit.fit();
    term.current = t;

    let ws: WebSocket | null = null;
    let closed = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const encoder = new TextEncoder();

    const connect = () => {
      if (closed) return;
      setStatus("connecting");
      ws = new WebSocket(api.terminalUrl(session.index, t.cols, t.rows));
      ws.binaryType = "arraybuffer";
      ws.onopen = () => {
        setStatus("open");
        sendSize();
      };
      ws.onmessage = (m) => {
        if (m.data instanceof ArrayBuffer) t.write(new Uint8Array(m.data));
        // Text frames are activity events; the list screen handles those, the terminal shows the bytes.
      };
      ws.onclose = (e) => {
        setStatus("closed");
        // 4404: the window is gone; 4401: the token stopped matching — neither is worth retrying.
        if (!closed && e.code !== 4404 && e.code !== 4401) retry = setTimeout(connect, 2000);
      };
      ws.onerror = () => ws?.close();
    };
    const sendSize = () => {
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "resize", cols: t.cols, rows: t.rows }));
      }
    };
    const dataSub = t.onData((s) => {
      if (ws?.readyState === WebSocket.OPEN) ws.send(encoder.encode(s));
    });
    const binarySub = t.onBinary((s) => {
      if (ws?.readyState === WebSocket.OPEN) ws.send(Uint8Array.from(s, (c) => c.charCodeAt(0)));
    });
    // A finger drag scrolls tmux's history: see touchScroll.ts for why xterm.js cannot do it alone.
    const stopTouch = attachTouchScroll(el, t, (s) => {
      if (ws?.readyState === WebSocket.OPEN) ws.send(encoder.encode(s));
    });
    const observer = new ResizeObserver(() => {
      fit.fit();
      sendSize();
    });
    observer.observe(el);
    // The soft keyboard resizes the visual viewport, not always the layout box.
    const vv = window.visualViewport;
    const onViewport = () => {
      // Leaves room for the input row and the key bar under the terminal (measured, so a wrapped bar still fits).
      const below = (footer.current?.offsetHeight ?? 52) + 16;
      el.style.height = `${(vv?.height ?? window.innerHeight) - el.getBoundingClientRect().top - below}px`;
      fit.fit();
      sendSize();
    };
    vv?.addEventListener("resize", onViewport);
    onViewport();
    connect();

    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      vv?.removeEventListener("resize", onViewport);
      observer.disconnect();
      stopTouch();
      dataSub.dispose();
      binarySub.dispose();
      ws?.close();
      t.dispose();
      term.current = null;
    };
  }, [api, session.index]);

  const saveReplies = () => {
    const list = (editing ?? "")
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (list.length > 0) {
      setReplies(list);
      saveQuickReplies(list);
    }
    setEditing(null);
  };

  const submit = async () => {
    const line = lineToSend(text, bang);
    if (line === "") return;
    setError("");
    try {
      await api.send(session.index, line, true);
      const next = remember(history, line);
      setHistory(next);
      saveHistory(next);
      setText("");
      setAt(-1);
    } catch (e) {
      // The line stays in the field, so a dropped connection loses nothing typed.
      setError(e instanceof Error ? e.message : "send failed");
    }
  };

  const walk = (older: boolean) => {
    const to = step(at, older, history.length);
    setAt(to);
    setText(to === -1 ? "" : history[to]);
  };

  const openSwitcher = () => {
    setAccounts([]);
    void api
      .accounts()
      .then(setAccounts)
      .catch((e: Error) => {
        setAccounts(null);
        setError(e.message);
      });
  };

  /** The same conversation under `to`, in a new window beside this one; this window keeps running. */
  const switchTo = async (to: Account) => {
    setSwitching(true);
    try {
      onSwitch(await api.continueUnder(to.slot, to.label, session.index));
      setAccounts(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "could not open the window");
    } finally {
      setSwitching(false);
    }
  };

  const leaveScroll =() => void api.live(session.index).catch((e: Error) => setError(e.message));

  return (
    <div className="screen terminal">
      <header>
        <button className="ghost" onClick={onBack} aria-label="back">
          ‹
        </button>
        <span className="name">
          {session.name}
          {account && <span className="muted small account"> {accountLine(account)}</span>}
        </span>
        <span className={`muted small status-${status}`}>{status}</span>
        <button className="ghost" onClick={() => term.current?.focus()} aria-label="keyboard">
          ⌨
        </button>
        <button className="ghost" onClick={openSwitcher} aria-label="continue under another account">
          ⇄
        </button>
        <button className="ghost" onClick={leaveScroll} aria-label="back to the live screen">
          ⤓
        </button>
        <button className="ghost" onClick={() => setEditing(replies.join("\n"))} aria-label="edit quick replies">
          ⋯
        </button>
      </header>
      <div className="term-box" ref={box} />
      <div className="footer" ref={footer}>
        {error && <div className="small status-closed">{error}</div>}
        <div className="input-row">
          <button
            className={bang ? "key bang on" : "key bang"}
            aria-pressed={bang}
            aria-label="shell command mode"
            onClick={() => setBang(!bang)}
          >
            !
          </button>
          <input
            value={text}
            placeholder={bang ? "shell command" : "message"}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            onChange={(e) => {
              setText(e.target.value);
              setAt(-1);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submit();
            }}
          />
          <button className="ghost" aria-label="older line" onClick={() => walk(true)}>
            ▲
          </button>
          <button className="ghost" aria-label="newer line" onClick={() => walk(false)}>
            ▼
          </button>
          <button className="key" onClick={() => void submit()}>
            Send
          </button>
        </div>
        <div className="bar">
          {SPECIAL_KEYS.map(([label, key]) => (
            <button
              key={key}
              className="key"
              onClick={() => void api.key(session.index, key).catch((e: Error) => setError(e.message))}
            >
              {label}
            </button>
          ))}
          {replies.map((r) => (
            <button
              key={r}
              className="reply"
              onClick={() => void api.send(session.index, r, true).catch((e: Error) => setError(e.message))}
            >
              {r}
            </button>
          ))}
        </div>
      </div>
      {accounts !== null && (
        <div className="sheet" role="dialog" aria-label="continue under another account">
          <div className="sheet-body">
            <div className="small muted">Continue this conversation under… (opens a new window; this one keeps running)</div>
            {accounts.length === 0 && <div className="small muted">loading…</div>}
            {accounts.map((a) => (
              <button
                key={a.slot}
                className="key"
                disabled={switching || a.slot === session.slot}
                onClick={() => void switchTo(a)}
              >
                {a.label} · 5h {a.fiveHour}% · 7d {a.sevenDay}%{a.slot === session.slot ? " (this one)" : ""}
              </button>
            ))}
            <div className="sheet-actions">
              <button className="ghost" onClick={() => setAccounts(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      {editing !== null && (
        <div className="sheet" role="dialog" aria-label="quick replies">
          <div className="sheet-body">
            <div className="small muted">Quick replies, one per line</div>
            <textarea
              value={editing}
              rows={8}
              autoCapitalize="off"
              spellCheck={false}
              onChange={(e) => setEditing(e.target.value)}
            />
            <div className="sheet-actions">
              <button className="ghost" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button className="key" onClick={saveReplies}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
