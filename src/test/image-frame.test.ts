import { describe, expect, it } from "vitest";
import { AI_ASPECT_RATIOS, cropRectFor, fitWithin, matchesAspect, nearestAspectRatio, padToAspectRatio } from "@/lib/image-frame";
import { daysLeft, expiryLabel } from "@/lib/visualizations";

const ratio = (r: string) => { const [a, b] = r.split(":").map(Number); return a / b; };

describe("nearestAspectRatio", () => {
  it("keeps supported ratios unchanged", () => {
    expect(nearestAspectRatio(3000, 4000)).toBe("3:4");
    expect(nearestAspectRatio(1080, 1920)).toBe("9:16");
    expect(nearestAspectRatio(1000, 1000)).toBe("1:1");
  });
  it("maps a tall phone screenshot to the closest supported ratio", () => {
    expect(nearestAspectRatio(1170, 2532)).toBe("9:16");
  });
});

describe("padToAspectRatio", () => {
  it("does not pad an image that already has a supported ratio", () => {
    const f = padToAspectRatio(1536, 2048);
    expect(f).toMatchObject({ aspectRatio: "3:4", width: 1536, height: 2048, offsetX: 0, offsetY: 0 });
  });
  it.each([[1170, 2532], [2048, 900], [1000, 1100], [777, 1333]])("never crops or scales %ix%i", (w, h) => {
    const f = padToAspectRatio(w, h);
    expect(AI_ASPECT_RATIOS).toContain(f.aspectRatio);
    expect(f.width).toBeGreaterThanOrEqual(w);
    expect(f.height).toBeGreaterThanOrEqual(h);
    expect(f.width === w || f.height === h).toBe(true);
    expect(Math.abs(f.width / f.height - ratio(f.aspectRatio))).toBeLessThan(0.01);
    expect(f.offsetX + w).toBeLessThanOrEqual(f.width);
    expect(f.offsetY + h).toBeLessThanOrEqual(f.height);
  });
});

describe("cropRectFor", () => {
  it("cuts the original area out of a result rendered at another resolution", () => {
    const f = padToAspectRatio(1170, 2532); // dopełnione do 9:16
    const crop = cropRectFor(f.rect, 900, 1600);
    expect(crop.sy).toBe(0);
    expect(crop.sh).toBe(1600);
    expect(crop.sw / crop.sh).toBeCloseTo(1170 / 2532, 2);
    expect(crop.sx * 2 + crop.sw).toBeLessThanOrEqual(900 + 1);
  });
});

describe("matchesAspect / fitWithin", () => {
  it("detects a result with different proportions", () => {
    expect(matchesAspect(896, 1152, 1536, 2048)).toBe(false);
    expect(matchesAspect(768, 1024, 1536, 2048)).toBe(true);
  });
  it("downscales without changing proportions", () => {
    expect(fitWithin(4000, 3000, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(fitWithin(800, 600, 2048)).toEqual({ width: 800, height: 600 });
  });
});

describe("visualization expiry", () => {
  const now = Date.parse("2026-12-16T12:00:00Z");
  it("counts remaining days", () => {
    expect(daysLeft("2026-12-23T12:00:00Z", now)).toBe(7);
    expect(expiryLabel("2026-12-23T12:00:00Z", now)).toBe("Wygasa za 7 dni");
    expect(expiryLabel("2026-12-16T20:00:00Z", now)).toBe("Wygasa w ciągu doby");
  });
});

import { bookingLink, matchLink, visualizationNote } from "@/lib/visualizations";

describe("reuse of saved visualizations", () => {
  it("builds the matching and booking links", () => {
    expect(matchLink("abc-1")).toBe("/?vis=abc-1#salons");
    expect(bookingLink({ note: "Stylizacja: Cat Eye", style_name: "Cat Eye" })).toBe("/bookings?note=Stylizacja%3A%20Cat%20Eye");
    expect(bookingLink({ note: "", style_name: "" })).toBe("/bookings");
  });
  it("falls back to the style name when the note is empty", () => {
    expect(visualizationNote({ note: "", style_name: "Fox Eye" })).toBe("Stylizacja: Fox Eye");
  });
});
