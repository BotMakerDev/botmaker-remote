/** The terminal's input row: what it sends, and the history behind its ▲▼. Pure, so a test can hold it. */

const HISTORY_KEY = "botmaker-remote.inputHistory";

/** Lines kept; the newest first. */
export const HISTORY_MAX = 30;

/**
 * The line to send. `bang` is Claude Code's bash mode: a leading `!` runs the rest as a shell command. A line
 * that already starts with `!` is left alone, so typing it by hand with the toggle on does not send `!!ls`.
 * Blank in, blank out: nothing is sent for an empty field.
 */
export function lineToSend(text: string, bang: boolean): string {
  const t = text.trim();
  if (t === "") return "";
  return bang && !t.startsWith("!") ? `!${t}` : t;
}

/** `list` with `line` newest first, an earlier copy dropped, capped at `HISTORY_MAX`. Blank lines are not kept. */
export function remember(list: string[], line: string): string[] {
  const t = line.trim();
  if (t === "") return list;
  return [t, ...list.filter((l) => l !== t)].slice(0, HISTORY_MAX);
}

/**
 * Where ▲ or ▼ moves in the history. `at` is -1 for the field being typed in, 0 for the newest line. ▲ goes older
 * and stops at the oldest; ▼ goes newer and ends at -1, the typed line.
 */
export function step(at: number, older: boolean, length: number): number {
  if (length === 0) return -1;
  return older ? Math.min(at + 1, length - 1) : Math.max(at - 1, -1);
}

/** The terminal header's account line: `label · 5h 19% · 7d 40%`; empty when the window has no known account. */
export function accountLine(account?: { label: string; fiveHour: number; sevenDay: number }): string {
  return account ? `${account.label} · 5h ${account.fiveHour}% · 7d ${account.sevenDay}%` : "";
}

export function loadHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((l): l is string => typeof l === "string").slice(0, HISTORY_MAX) : [];
  } catch {
    return [];
  }
}

export function saveHistory(list: string[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable: the history lasts this run */
  }
}
