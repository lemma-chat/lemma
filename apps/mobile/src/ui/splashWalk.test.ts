import { describe, expect, it } from "vitest";
import { mascot } from "@comamessenger/tokens";
import {
  DELIVER_FADE_AT,
  FADE_MS,
  REST_POSE,
  RISE_MS,
  STEP_FRAMES,
  STEP_MS,
  STRIDE,
  bodyPath,
  doneAt,
  fadeStartAt,
  feetPath,
  relativeOutline,
  splashPose,
  stopAt,
  trackPath,
  type SplashFinale,
} from "./splashWalk";

const LOADING = Infinity;
const GROUND = mascot.feet.regular[0][1];
const finales: SplashFinale[] = ["quick", "delivered"];

/** Start of every frame of the walk, over a few steps. */
function frameStarts(steps: number): number[] {
  const out: number[] = [];
  for (let s = 0; s < steps; s++) {
    let t = RISE_MS + s * STEP_MS;
    for (const f of STEP_FRAMES) {
      out.push(t);
      t += f.ms;
    }
  }
  return out;
}

describe("splash walk frames", () => {
  it("starts from exactly the native splash frame", () => {
    for (const finale of finales) {
      expect(splashPose(0, LOADING, finale, false)).toEqual(REST_POSE);
    }
    expect(REST_POSE.feet).toEqual(
      mascot.feet.regular.flatMap(([x, y]) => [x, y]),
    );
  });

  it("keeps the body outline identical after making it relative", () => {
    const outline = relativeOutline(mascot.body);
    const abs = outline.tail.replace(/z$/, "").match(/[hv]-?\d+/g) ?? [];
    let x = outline.x;
    let y = outline.y;
    let rebuilt = `M${x} ${y}`;
    for (const seg of abs) {
      const n = Number(seg.slice(1));
      if (seg[0] === "h") rebuilt += `H${(x += n)}`;
      else rebuilt += `V${(y += n)}`;
    }
    expect(`${rebuilt}Z`).toBe(mascot.body);
    expect(bodyPath(REST_POSE)).toBe(
      `M${outline.x} ${outline.y}${outline.tail}`,
    );
  });

  it("is a cycle: every footfall repeats the same pose", () => {
    const first = splashPose(RISE_MS, LOADING, "quick", false);
    for (let s = 1; s < 6; s++) {
      const pose = splashPose(RISE_MS + s * STEP_MS, LOADING, "quick", false);
      expect(pose.feet).toEqual(first.feet);
      expect(pose.bodyY).toBe(first.bodyY);
      expect(pose.trackShift).toBe(s * STRIDE);
    }
    // Both feet are down on a footfall: the icon's stance, lifted on legs.
    expect(first.feet).toEqual(REST_POSE.feet);
    expect(first.bodyY).toBeLessThan(0);
  });

  it("opens each pair on a step without crossing the other pair", () => {
    const poses = frameStarts(1).map((t) =>
      splashPose(t, LOADING, "quick", false),
    );
    const [left, , right] = REST_POSE.feet;
    for (const { feet } of poses) {
      expect(feet[0] - left).toBe(right - feet[2]);
      expect(feet[0] + mascot.feet.regular[0][2]).toBeLessThan(feet[2]);
    }
    expect(poses.some((p) => p.feet[1] < GROUND)).toBe(true);
    expect(
      poses.some((p) => p.feet[0] - left > mascot.feet.regular[0][2] / 2),
    ).toBe(true);
  });

  it("barely bobs the body and moves only in whole frames", () => {
    const ys = new Set(
      Array.from(
        { length: 2000 },
        (_, t) => splashPose(RISE_MS + t, LOADING, "quick", false).bodyY,
      ),
    );
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(6);
    // Within a frame nothing changes: the motion is stepped, not tweened.
    for (const t of frameStarts(3)) {
      const a = splashPose(t, LOADING, "quick", false);
      const b = splashPose(t + 40, LOADING, "quick", false);
      expect(feetPath(b)).toBe(feetPath(a));
    }
  });

  it("draws two overlapping pairs at rest and four separate soles at full stride", () => {
    expect(feetPath(REST_POSE).match(/M/g)).toHaveLength(2);
    const step = splashPose(frameStarts(1)[3]!, LOADING, "quick", false);
    const soleY = GROUND + step.bodyY + 24;
    const soles = [...feetPath(step).matchAll(/M(-?\d+) (-?\d+)/g)]
      .filter((m) => Number(m[2]) === soleY)
      .map((m) => Number(m[1]))
      .sort((a, b) => a - b);
    expect(soles).toHaveLength(4);
    for (let i = 1; i < soles.length; i++) {
      expect(soles[i]! - soles[i - 1]!).toBeGreaterThan(
        mascot.feet.regular[0][2],
      );
    }
  });

  it("scrolls the track under the feet", () => {
    const a = splashPose(RISE_MS, LOADING, "quick", false);
    const b = splashPose(RISE_MS + STEP_FRAMES[0].ms, LOADING, "quick", false);
    expect(trackPath(a, 0, 600)).not.toBe(trackPath(b, 0, 600));
    // A whole stride later the pattern is back in place.
    const c = splashPose(RISE_MS + STEP_MS, LOADING, "quick", false);
    expect(trackPath(c, 0, 600)).toBe(trackPath(a, 0, 600));
    expect(trackPath(REST_POSE, 1, 600)).toBe("M0 0");
  });
});

describe("splash timing", () => {
  it("keeps walking while the app loads", () => {
    for (const finale of finales) {
      expect(stopAt(LOADING, finale)).toBe(Infinity);
      expect(doneAt(LOADING, finale, false)).toBe(Infinity);
      expect(splashPose(60_000, LOADING, finale, false).opacity).toBe(1);
    }
  });

  it("stops on a footfall no later than one step after the app is ready", () => {
    for (let ready = 0; ready < 5000; ready += 7) {
      for (const finale of finales) {
        const stop = stopAt(ready, finale);
        expect(stop).toBeGreaterThanOrEqual(ready);
        expect(stop - ready).toBeLessThanOrEqual(STEP_MS);
        const pose = splashPose(stop, ready, finale, false);
        if (stop >= RISE_MS) expect(pose.feet[1]).toBe(GROUND);
      }
    }
  });

  it("quick: starts fading within 0.4 s and holds the stopped pose", () => {
    for (let ready = 0; ready < 5000; ready += 13) {
      const fade = fadeStartAt(ready, "quick", false);
      expect(fade - ready).toBeLessThanOrEqual(400);
      expect(doneAt(ready, "quick", false)).toBe(fade + FADE_MS);
      const held = splashPose(fade + 100, ready, "quick", false);
      expect(held.feet).toEqual(splashPose(fade, ready, "quick", false).feet);
      expect(held.opacity).toBeGreaterThan(0);
      expect(held.opacity).toBeLessThan(1);
      expect(splashPose(fade + FADE_MS, ready, "quick", false).opacity).toBe(0);
    }
    // Ready before the first frame: the icon frame just fades.
    expect(fadeStartAt(0, "quick", false)).toBe(0);
  });

  it("delivered: sits down, unhooks the bubble, shows ✓✓, then fades", () => {
    const ready = 1000;
    const stop = stopAt(ready, "delivered");
    const at = (d: number) => splashPose(stop + d, ready, "delivered", false);
    expect(at(0).tether).toBe(1);
    expect(at(0).delivered).toBe(false);
    expect(at(100).tether).toBe(0.5);
    const after = at(250);
    expect(after.tether).toBe(0);
    expect(after.delivered).toBe(true);
    expect(after.bodyY).toBe(0);
    expect(after.feet).toEqual(REST_POSE.feet);
    expect(after.opacity).toBe(1);
    expect(fadeStartAt(ready, "delivered", false)).toBe(stop + DELIVER_FADE_AT);
    expect(at(DELIVER_FADE_AT + FADE_MS).opacity).toBe(0);
    // There is always a bubble to deliver, even when ready at once.
    expect(stopAt(0, "delivered")).toBe(RISE_MS);
  });

  it("reduce motion: the icon stands still and fades as soon as the app is ready", () => {
    for (const finale of finales) {
      for (const t of [0, 300, 1700]) {
        const pose = splashPose(t, LOADING, finale, true);
        expect({ ...pose, opacity: 1 }).toEqual(REST_POSE);
        expect(pose.opacity).toBe(1);
      }
      expect(fadeStartAt(500, finale, true)).toBe(500);
      expect(splashPose(610, 500, finale, true).opacity).toBeCloseTo(0.5);
      expect(doneAt(500, finale, true)).toBe(500 + FADE_MS);
    }
  });
});
