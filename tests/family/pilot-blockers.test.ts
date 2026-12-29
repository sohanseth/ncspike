// Review 08's blockers B3 and B4, as far as code can show them: no way from the pilot screens into the earlier cloud
// app, developer options only by a deliberate gesture, and the app opening on Today. Made-up data only.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  DEVELOPER_KEY,
  DEVELOPER_TAPS,
  DEVELOPER_WINDOW_MS,
  forgetEverything,
  isDeveloper,
  setDeveloper,
  tapVersion,
  type KeyValue,
} from "@/lib/family/store";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const memory = (): KeyValue & { data: Record<string, string> } => {
  const data: Record<string, string> = {};
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
};

describe("B3: no route from the pilot screens to the earlier app", () => {
  const pilotScreens = [
    "src/routes/family.tsx",
    "src/routes/family_.privacy.tsx",
    "src/routes/today.tsx",
    "src/routes/labs.offline-proof.tsx",
    "src/components/today-live/LiveSheets.tsx",
  ];

  it("no pilot screen links to the earlier app's home", () => {
    for (const f of pilotScreens)
      expect(read(f), f).not.toMatch(/to="\/workspace"|href="\/workspace"/);
  });

  it("the reader check is only inside developer options", () => {
    const src = read("src/routes/family.tsx");
    const at = src.indexOf('to="/workspace/reader"');
    expect(src.split('to="/workspace/reader"')).toHaveLength(2);
    expect(src.lastIndexOf("{developer ? (", at)).toBeGreaterThan(-1);
    expect(src.lastIndexOf("Developer options", at)).toBeGreaterThan(
      src.lastIndexOf("{developer ? (", at),
    );
  });

  it("the privacy notice no longer points to Labs or the earlier app", () => {
    expect(read("src/routes/family_.privacy.tsx")).not.toMatch(/Labs|earlier NeuralConnexions app/);
  });
});

describe("B3: developer options", () => {
  it("seven taps within four seconds turn them on; fewer, or slower, don't", () => {
    let taps: number[] = [];
    let toggled = false;
    for (let i = 0; i < DEVELOPER_TAPS; i++) {
      const r = tapVersion(taps, 1000 + i * 300);
      taps = r.taps;
      toggled = toggled || r.toggle;
    }
    expect(toggled).toBe(true);

    let slow: number[] = [];
    let slowToggled = false;
    for (let i = 0; i < DEVELOPER_TAPS; i++) {
      const r = tapVersion(slow, i * (DEVELOPER_WINDOW_MS / 3));
      slow = r.taps;
      slowToggled = slowToggled || r.toggle;
    }
    expect(slowToggled).toBe(false);

    let six: number[] = [];
    for (let i = 0; i < DEVELOPER_TAPS - 1; i++) six = tapVersion(six, i * 100).taps;
    expect(six).toHaveLength(DEVELOPER_TAPS - 1);
  });

  it("are off by default, remembered when on, and cleared by Delete everything", () => {
    const kv = memory();
    expect(isDeveloper(kv)).toBe(false);
    setDeveloper(true, kv);
    expect(isDeveloper(kv)).toBe(true);
    forgetEverything(kv);
    expect(isDeveloper(kv)).toBe(false);
    expect(kv.data[DEVELOPER_KEY]).toBe("");
  });
});

describe("B4: the app opens on Today, and Your week reads Today's store", () => {
  it("the iPhone app opens on Today", () => {
    const src = read("src/routes/index.tsx");
    expect(src).toMatch(
      /isNativePlatform\(\)\) void navigate\(\{ to: "\/today", replace: true \}\)/,
    );
    expect(src).not.toMatch(/to: "\/family", replace: true/);
  });

  it("Your week opens Today's own space and marks its weekly rows", () => {
    const src = read("src/routes/family.tsx");
    expect(src).toContain("openSpace(d, contextFor(user?.id))");
    expect(src).toContain("yourWeekMarks(todayState, today)");
    expect(src).toContain('to="/today"');
  });
});
