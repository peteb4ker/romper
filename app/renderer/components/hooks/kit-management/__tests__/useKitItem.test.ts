import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useKitItem } from "../useKitItem";

describe("[UC-08] useKitItem", () => {
  it.each<[string, Record<number | string, string> | undefined, string]>([
    ["no voice names", undefined, "Folder"],
    ["empty voice names", {}, "Folder"],
    ["vox", { 1: "vox" }, "Vocal Kit"],
    ["vox in capitals", { 1: "VOX" }, "Vocal Kit"],
    ["several vox voices", { 1: "vox", 2: "vox", 3: "VOX" }, "Vocal Kit"],
    ["loop", { 1: "loop" }, "Loop Kit"],
    ["fx", { 1: "fx" }, "FX Kit"],
    ["only synth", { 1: "synth", 2: "synth" }, "Synth/Bass Kit"],
    ["only bass", { 1: "bass", 2: "bass" }, "Synth/Bass Kit"],
    ["synth and bass", { 1: "synth", 2: "bass" }, "Synth/Bass Kit"],
    ["synth and bass in capitals", { 1: "SYNTH", 2: "Bass" }, "Synth/Bass Kit"],
    ["drums", { 1: "kick", 2: "snare", 3: "hihat" }, "Drum Kit"],
    ["synth with a drum", { 1: "synth", 2: "kick", 3: "bass" }, "Drum Kit"],
    ["vox, loop and fx", { 1: "vox", 2: "loop", 3: "fx" }, "Drum Kit"],
    ["string keys", { voice1: "kick", voice2: "snare" }, "Drum Kit"],
  ])("labels a kit with %s", (_, voiceNames, label) => {
    const { result } = renderHook(() => useKitItem(voiceNames));
    expect(result.current.iconLabel).toBe(label);
  });

  it.each(["", "   ", "...", "loading"])(
    "ignores the placeholder name %j",
    (placeholder) => {
      const label = (voiceNames: Record<number, string>) =>
        renderHook(() => useKitItem(voiceNames)).result.current.iconLabel;
      expect(label({ 1: placeholder })).toBe("Folder");
      expect(label({ 1: "vox", 2: placeholder })).toBe("Vocal Kit");
      expect(label({ 1: "kick", 2: placeholder, 3: "snare" })).toBe("Drum Kit");
    },
  );
});
