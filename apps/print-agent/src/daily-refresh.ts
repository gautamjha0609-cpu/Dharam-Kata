/**
 * Runs `run` once every 24 hours. It compares clock time instead of using one long timer, so hours spent asleep or hibernating count:
 * a PC that slept for a week runs it at the first check after waking.
 */
export class DailyRefresh {
  private last: number;
  constructor(private readonly run: () => void, private readonly now: () => number = () => Date.now(), private readonly everyMs = 24 * 60 * 60_000) {
    this.last = now();
  }
  check(): void {
    const t = this.now();
    // a clock set backwards must not postpone the next run
    if (t - this.last < this.everyMs && t >= this.last) return;
    this.last = t;
    this.run();
  }
}
