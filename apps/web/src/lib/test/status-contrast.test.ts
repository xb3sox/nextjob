import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Status Badges (success, warning, destructive) write their color as text
 * on a tint of the same color: 10% in light mode, 20% in dark mode. Their
 * labels are small, so every palette must give them at least 4.5:1 (WCAG
 * AA) over both the page background and cards.
 */
const PALETTES = fileURLToPath(
  new URL(
    "../../../../../packages/ui/shared/src/styles/themes/colors",
    import.meta.url,
  ),
);

type Oklch = [number, number, number];

const clamp = (v: number) => Math.min(1, Math.max(0, v));

const oklchToLinearSrgb = ([L, C, h]: Oklch): Oklch => {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
};

const encode = (v: number) =>
  v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
const decode = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const luminance = ([r, g, b]: Oklch) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** `color` at `alpha` over `surface`, blended in sRGB as browsers do. */
const tint = (color: Oklch, alpha: number, surface: Oklch): Oklch => {
  const fg = oklchToLinearSrgb(color).map(encode);
  const bg = oklchToLinearSrgb(surface).map(encode);
  const [r = 0, g = 0, b = 0] = fg.map((v, i) =>
    decode(v * alpha + (bg[i] ?? 0) * (1 - alpha)),
  );
  return [r, g, b];
};

const contrast = (a: Oklch, b: Oklch) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
};

const readToken = (block: string, key: string): Oklch => {
  const match = new RegExp(`(?:^|\\s)"?${key}"?: \\[([^\\]]+)\\]`).exec(block);
  const [L = 0, C = 0, h = 0] = (match?.[1] ?? "").split(",").map(Number);
  if (!match) throw new Error(`${key} not found`);
  return [L, C, h];
};

const MODES = [
  { mode: "light", alpha: 0.1 },
  { mode: "dark", alpha: 0.2 },
] as const;

describe("status badge contrast", () => {
  const palettes = readdirSync(PALETTES).filter((file) => file.endsWith(".ts"));

  it("checks every palette", () => {
    expect(palettes.length).toBeGreaterThanOrEqual(10);
  });

  for (const file of palettes) {
    const [light = "", dark = ""] = readFileSync(
      join(PALETTES, file),
      "utf8",
    ).split("[ThemeMode.DARK]");
    for (const { mode, alpha } of MODES) {
      const block = mode === "light" ? light : dark;
      for (const status of ["success", "warning", "destructive"]) {
        it(`${file} ${mode} ${status} reaches 4.5:1`, () => {
          const color = readToken(block, status);
          for (const surface of ["background", "card"]) {
            const ratio = contrast(
              oklchToLinearSrgb(color),
              tint(color, alpha, readToken(block, surface)),
            );
            // Rounded to two places so a failure names the ratio and surface.
            expect({ surface, ratio: Number(ratio.toFixed(2)) }).toEqual({
              surface,
              ratio: expect.toSatisfy((value: number) => value >= 4.5),
            });
          }
        });
      }
    }
  }
});

/**
 * The `pipeline` theme (DESIGN.md Colors) also promises the active sidebar
 * step is readable (4.5:1) and that field outlines reach 3:1 on the page and
 * on cards, in both modes.
 */
describe("pipeline theme contrast", () => {
  const [light = "", dark = ""] = readFileSync(
    join(PALETTES, "pipeline.ts"),
    "utf8",
  ).split("[ThemeMode.DARK]");

  for (const { mode } of MODES) {
    const block = mode === "light" ? light : dark;
    const ratioOf = (foreground: string, background: string) =>
      Number(
        contrast(
          oklchToLinearSrgb(readToken(block, foreground)),
          oklchToLinearSrgb(readToken(block, background)),
        ).toFixed(2),
      );

    it(`${mode} sidebar-accent-foreground on sidebar-accent reaches 4.5:1`, () => {
      expect(
        ratioOf("sidebar-accent-foreground", "sidebar-accent"),
      ).toBeGreaterThanOrEqual(4.5);
    });

    for (const surface of ["background", "card"]) {
      it(`${mode} input on ${surface} reaches 3:1`, () => {
        expect(ratioOf("input", surface)).toBeGreaterThanOrEqual(3);
      });
    }
  }
});

/**
 * The checks above prove the opaque `input` and `destructive` tokens. A
 * field edge drawn with an opacity modifier (`border-input/30`, a dimmed
 * switch track, a faded invalid border) renders below 3:1 even though the
 * token passes, so the vendored components must not use one.
 */
const COMPONENT_DIRS = [
  "../../../../../packages/ui/web/src/components",
  "../../../../../packages/ui/mobile/src/components",
].map((dir) => fileURLToPath(new URL(dir, import.meta.url)));

const TRANSLUCENT_EDGE =
  /(?:border-input|data-unchecked:bg-input)\/\d+|aria-invalid[^\s"'`]*border-destructive\/\d+/u;

const SWITCH_TRACK_EDGE = new RegExp(
  `${TRANSLUCENT_EDGE.source}|bg-input\\/\\d+`,
  "u",
);

describe("field edges are drawn at full strength", () => {
  for (const dir of COMPONENT_DIRS) {
    for (const file of readdirSync(dir).filter((name) =>
      name.endsWith(".tsx"),
    )) {
      it(`${file} (${dir.includes("mobile") ? "mobile" : "web"})`, () => {
        // A switch track has no border, so its fill is the edge.
        const edge =
          file === "switch.tsx" ? SWITCH_TRACK_EDGE : TRANSLUCENT_EDGE;
        const offending = readFileSync(join(dir, file), "utf8")
          .split("\n")
          .filter((line) => edge.test(line))
          .map((line) => line.trim().slice(0, 120));
        expect(offending).toEqual([]);
      });
    }
  }
});
