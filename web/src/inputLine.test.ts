import { describe, expect, it } from "vitest";
import { HISTORY_MAX, lineToSend, remember, step } from "./inputLine";

describe("lineToSend", () => {
  it("prefixes ! only when the toggle is on and the line has none", () => {
    expect(lineToSend("ls -la", true)).toBe("!ls -la");
    expect(lineToSend("!ls", true)).toBe("!ls");
    expect(lineToSend("ls", false)).toBe("ls");
    expect(lineToSend("  /clear  ", false)).toBe("/clear");
  });
  it("sends nothing for a blank field", () => {
    expect(lineToSend("   ", true)).toBe("");
  });
});

describe("remember", () => {
  it("puts the newest first and drops its earlier copy", () => {
    expect(remember(["b", "a"], "a")).toEqual(["a", "b"]);
  });
  it("ignores a blank line and caps the list", () => {
    expect(remember(["a"], "  ")).toEqual(["a"]);
    const full = Array.from({ length: HISTORY_MAX }, (_, i) => `l${i}`);
    const next = remember(full, "new");
    expect(next).toHaveLength(HISTORY_MAX);
    expect(next[0]).toBe("new");
  });
});

describe("step", () => {
  it("walks older, stops at the oldest, and comes back to the typed line", () => {
    expect(step(-1, true, 3)).toBe(0);
    expect(step(2, true, 3)).toBe(2);
    expect(step(0, false, 3)).toBe(-1);
    expect(step(-1, false, 3)).toBe(-1);
  });
  it("does nothing with no history", () => {
    expect(step(-1, true, 0)).toBe(-1);
  });
});
