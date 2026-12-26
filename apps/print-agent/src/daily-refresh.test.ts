import { describe, expect, it } from "vitest";
import { DailyRefresh } from "./daily-refresh";

const H = 60 * 60_000;

describe("daily refresh", () => {
  const make = () => {
    const c = { t: 1_000_000_000, runs: 0 };
    return { c, d: new DailyRefresh(() => c.runs++, () => c.t) };
  };
  it("runs once a day, however often it is checked", () => {
    const { c, d } = make();
    for (let i = 0; i < 6 * 24 * 3; i++) { c.t += 10 * 60_000; d.check(); }
    expect(c.runs).toBe(3);
  });
  it("runs at the first check after a long sleep, only once", () => {
    const { c, d } = make();
    c.t += 7 * 24 * H; d.check(); d.check();
    expect(c.runs).toBe(1);
  });
  it("is not postponed by a clock set backwards", () => {
    const { c, d } = make();
    c.t -= 30 * 24 * H; d.check();
    expect(c.runs).toBe(1);
  });
});
