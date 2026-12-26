import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The signal connection lives in the hidden helper page: its real script is run here against a fake WebSocket. */
const script = /<script>([\s\S]*)<\/script>/.exec(readFileSync(join(__dirname, "..", "ui", "scale.html"), "utf8"))![1]!;

class FakeSocket {
  static all: FakeSocket[] = [];
  sent: { event: string; topic: string }[] = [];
  closed = false;
  onopen?: () => void;
  onmessage?: (m: { data: string }) => void;
  onclose?: () => void;
  constructor() { FakeSocket.all.push(this); }
  send(s: string) { this.sent.push(JSON.parse(s)); }
  close() { this.closed = true; }
  say(event: string, payload: object = {}, topic = "realtime:dk-agent-x") { this.onmessage?.({ data: JSON.stringify({ event, topic, payload }) }); }
}

function load() {
  const events: { type: string; status?: string; name?: string }[] = [];
  const window: Record<string, unknown> & { dkSignal?: (c: object | null) => void } = { dkBridge: { event: (e: { type: string }) => events.push(e), data: () => {} } };
  runInNewContext(script, { window, navigator: { serial: { addEventListener: () => {} } }, WebSocket: FakeSocket, setTimeout, setInterval, clearTimeout, clearInterval, Date, encodeURIComponent });
  const join = () => { window.dkSignal!({ url: "https://x.supabase.co", key: "k", topic: "dk-agent-x" }); const s = FakeSocket.all.at(-1)!; s.onopen!(); s.say("phx_reply", { status: "ok" }); return s; };
  return { events, window, join };
}
const statuses = (e: { type: string; status?: string }[]) => e.filter((x) => x.type === "rt").map((x) => x.status);
const keepAlives = (s: FakeSocket) => s.sent.filter((m) => m.event === "heartbeat").length;

describe("signal connection", () => {
  beforeEach(() => { vi.useFakeTimers(); FakeSocket.all = []; });
  afterEach(() => { vi.useRealTimers(); });

  it.each([["phx_close", {}], ["phx_error", {}], ["system", { status: "error" }]])("rejoins when the server drops the channel (%s)", (event, payload) => {
    const { events, join } = load();
    const first = join();
    first.say(event, payload);
    expect(first.closed).toBe(true);
    expect(statuses(events)).toEqual(["listening", "channel dropped"]);
    vi.advanceTimersByTime(5000);
    expect(FakeSocket.all).toHaveLength(2);
    FakeSocket.all[1]!.onopen!();
    expect(FakeSocket.all[1]!.sent[0]!.event).toBe("phx_join");
    first.onclose!(); // the old socket finishing later changes nothing
    vi.advanceTimersByTime(10_000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("tries again after a refused join", () => {
    const { events, window } = load();
    window.dkSignal!({ url: "https://x.supabase.co", key: "k", topic: "dk-agent-x" });
    FakeSocket.all[0]!.onopen!();
    FakeSocket.all[0]!.say("phx_reply", { status: "error" });
    expect(statuses(events)).toEqual(["join refused"]);
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("ignores messages about other topics", () => {
    const { join } = load();
    const s = join();
    s.say("phx_reply", { status: "error" }, "phoenix");
    s.say("phx_close", {}, "realtime:other");
    expect(s.closed).toBe(false);
  });

  it("keeps the new connection's keep-alive when the replaced one closes late", () => {
    const { join } = load();
    const first = join();
    const second = join();
    first.onclose!();
    vi.advanceTimersByTime(25_000);
    expect(keepAlives(second)).toBe(1);
    expect(keepAlives(first)).toBe(0);
  });
});
