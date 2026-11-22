// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FilmDialog } from "../film-dialog";

import type { Root } from "react-dom/client";

vi.mock("@workspace/i18n", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const text = {
  trigger: "Watch the 30-second example",
  title: "One application, start to finish",
  description: "A silent 30 second example with sample data.",
  transcriptTitle: "What the film shows",
  transcript: ["First beat.", "Second beat.", "Third beat."],
  unsupported: "This browser cannot play the video.",
} as const;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(createElement(FilmDialog, { text, locale: "en" })));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

const trigger = () => container.querySelector("button");
const video = () => document.querySelector("video");
const dialog = () => document.querySelector('[role="dialog"]');

const open = () => {
  act(() => {
    trigger()?.click();
  });
};

describe("FilmDialog", () => {
  it("is a labelled button and loads nothing until it is opened", () => {
    expect(trigger()?.textContent).toContain(text.trigger);
    expect(dialog()).toBeNull();
    expect(video()).toBeNull();
  });

  it("opens a dialog with a video that has controls and a poster and does not autoplay", () => {
    open();
    expect(dialog()).not.toBeNull();
    const element = video();
    expect(element).not.toBeNull();
    expect(element?.hasAttribute("controls")).toBe(true);
    expect(element?.hasAttribute("autoplay")).toBe(false);
    expect(element?.getAttribute("preload")).toBe("none");
    expect(element?.getAttribute("poster")).toMatch(/\/film\/.*\.jpg$/);
    expect(element?.querySelector("source")?.getAttribute("src")).toMatch(
      /\/film\/.*\.mp4$/,
    );
  });

  it("offers English, Spanish and Arabic captions", () => {
    open();
    const tracks = [...document.querySelectorAll("video track")];
    expect(tracks.map((track) => track.getAttribute("srclang"))).toEqual([
      "en",
      "es",
      "ar",
    ]);
    expect(
      tracks.every((track) => track.getAttribute("kind") === "captions"),
    ).toBe(true);
  });

  it.each([
    ["en", "en"],
    ["es", "es"],
    ["ar", "ar"],
    // A language without captions of its own gets English.
    ["fr", "en"],
  ])(
    "shows the captions for the page language by default (%s -> %s)",
    (locale, expected) => {
      act(() => root.render(createElement(FilmDialog, { text, locale })));
      open();
      const defaults = [...document.querySelectorAll("video track")]
        .filter((track) => track.hasAttribute("default"))
        .map((track) => track.getAttribute("srclang"));
      expect(defaults).toEqual([expected]);
    },
  );

  it("is named and described, and the film is tied to its transcript", () => {
    open();
    expect(dialog()?.textContent).toContain(text.title);
    expect(dialog()?.textContent).toContain(text.description);
    const describedBy = video()?.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    const transcript = document.getElementById(describedBy ?? "");
    expect(transcript).not.toBeNull();
    expect(transcript?.textContent).toContain(text.transcriptTitle);
    expect(
      [...(transcript?.querySelectorAll("li") ?? [])].map(
        (li) => li.textContent,
      ),
    ).toEqual([...text.transcript]);
  });

  it("removes the video when it is closed, so nothing keeps playing", () => {
    open();
    expect(video()).not.toBeNull();
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(video()).toBeNull();
  });
});
