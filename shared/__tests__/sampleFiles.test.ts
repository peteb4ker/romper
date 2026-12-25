import { describe, expect, it } from "vitest";

import { sampleFileType, withoutSampleExtension } from "../sampleFiles";

describe("[UC-19] the files Romper takes as samples", () => {
  it.each([
    ["kick.wav", "wav"],
    ["Kick 01.WAV", "wav"],
    ["kick.aif", "aiff"],
    ["kick.aiff", "aiff"],
    ["kick.aifc", "aiff"],
    ["/samples/v1.2/kick.flac", "flac"],
    ["kick.Mp3", "mp3"],
  ])("knows %s by its extension", (name, type) => {
    expect(sampleFileType(name)).toBe(type);
  });

  it.each(["kick.ogg", "kick.wav.txt", "kick", "wav", "", "/a.wav/kick"])(
    "doesn't take %j",
    (name) => {
      expect(sampleFileType(name)).toBeNull();
    },
  );

  it("drops a sample's extension, and nothing else's", () => {
    expect(withoutSampleExtension("kick.mp3")).toBe("kick");
    expect(withoutSampleExtension("kick.v2.wav")).toBe("kick.v2");
    expect(withoutSampleExtension("kick.v2")).toBe("kick.v2");
  });
});
