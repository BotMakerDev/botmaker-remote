import { httpBase, wsBase, type Endpoint } from "./config";

/** One tmux window, as `GET /api/sessions` describes it. */
export interface Session {
  index: number;
  name: string;
  command: string;
  /** The cswap slot the window was opened for; empty for a window the server did not open. */
  slot: string;
  /** That slot's account and usage, when `cswap list` named it. */
  account?: { label: string; fiveHour: number; sevenDay: number };
  state: "running" | "waiting" | "idle";
  message?: string;
  at?: string;
}

/** One cswap slot, as `GET /api/accounts` describes it. */
export interface Account {
  slot: string;
  label: string;
  fiveHour: number;
  sevenDay: number;
  active: boolean;
}

/** One directory, as `GET /api/dirs` describes it. `parent` is null at home: the browser goes no higher. */
export interface DirListing {
  path: string;
  parent: string | null;
  home: string;
  dirs: string[];
}

export interface Status {
  version: string;
  tmux: boolean;
  cswap: boolean;
  ntfy: boolean;
}

/** What the server pushes on `/ws/events` and on every terminal socket. */
export interface ActivityEvent {
  type: "activity";
  window: number;
  state: Session["state"];
  message: string;
  at: string;
}

/** The server's HTTP surface. Every call carries the token; a 401 is thrown as `unauthorized`. */
export class Api {
  constructor(private readonly ep: Endpoint) {}

  status(): Promise<Status> {
    return this.get("/api/status");
  }

  sessions(): Promise<Session[]> {
    return this.get("/api/sessions");
  }

  accounts(): Promise<Account[]> {
    return this.get("/api/accounts");
  }

  /** Opens a window running Claude under `slot`, started in `cwd` (the server's home when empty). */
  async open(slot: string, name: string, cwd: string): Promise<Session> {
    const res = await this.fetch("/api/sessions", {
      method: "POST",
      body: JSON.stringify({ slot, name, cwd }),
    });
    return (await res.json()) as Session;
  }

  /**
   * Opens a window running `claude --continue` under `slot`, in the directory window `from` is in: the same
   * conversation under another account. The window `from` keeps running.
   */
  async continueUnder(slot: string, name: string, from: number): Promise<Session> {
    const res = await this.fetch("/api/sessions", {
      method: "POST",
      body: JSON.stringify({ slot, name, continue: true, from }),
    });
    return (await res.json()) as Session;
  }

  /** A directory's sub-directories on the server; `path` empty is home. Nothing above home is listed. */
  dirs(path: string): Promise<DirListing> {
    return this.get(`/api/dirs?path=${encodeURIComponent(path)}`);
  }

  /** The directories sessions started in, newest first. */
  recentDirs(): Promise<string[]> {
    return this.get("/api/dirs/recent");
  }

  async close(index: number): Promise<void> {
    await this.fetch(`/api/sessions/${index}`, { method: "DELETE" });
  }

  /** Types text (and Enter by default) into a window, whether or not a terminal is open on it. */
  async send(index: number, text: string, enter = true): Promise<void> {
    await this.fetch(`/api/sessions/${index}/send`, {
      method: "POST",
      body: JSON.stringify({ text, enter }),
    });
  }

  /** Presses one key of the server's closed set: `Escape Tab BTab Enter Up Down Left Right PageUp PageDown C-c C-d`. */
  async key(index: number, key: string): Promise<void> {
    await this.fetch(`/api/sessions/${index}/send`, { method: "POST", body: JSON.stringify({ key }) });
  }

  /** Leaves scroll (copy) mode if the window is in it; the live screen is left alone. */
  async live(index: number): Promise<void> {
    await this.fetch(`/api/sessions/${index}/live`, { method: "POST" });
  }

  eventsUrl(): string {
    return `${wsBase(this.ep)}/ws/events?token=${encodeURIComponent(this.ep.token)}`;
  }

  terminalUrl(index: number, cols: number, rows: number): string {
    return `${wsBase(this.ep)}/ws/term/${index}?token=${encodeURIComponent(this.ep.token)}&cols=${cols}&rows=${rows}`;
  }

  private async get<T>(path: string): Promise<T> {
    const res = await this.fetch(path);
    return (await res.json()) as T;
  }

  private async fetch(path: string, init: RequestInit = {}): Promise<Response> {
    const res = await fetch(httpBase(this.ep) + path, {
      // A host the phone has no route to can leave a request pending for minutes; ten seconds says "unreachable".
      signal: AbortSignal.timeout(10_000),
      ...init,
      headers: {
        "X-Botmaker-Token": this.ep.token,
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });
    if (res.status === 401) throw new Error("unauthorized");
    if (!res.ok) {
      let detail = res.statusText;
      try {
        detail = ((await res.json()) as { error?: string }).error ?? detail;
      } catch {
        /* no body */
      }
      throw new Error(detail);
    }
    return res;
  }
}
