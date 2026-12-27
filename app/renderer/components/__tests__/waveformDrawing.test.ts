import { beforeEach, describe, expect, it, vi } from "vitest";

import { sampleAudioVersion } from "../../utils/sampleAudioCache";
import {
  clearWaveformOutlines,
  drawEnvelope,
  scanOutline,
} from "../waveformDrawing";

vi.mock("../../utils/sampleAudioCache", () => ({
  sampleAudioVersion: vi.fn(),
}));

const canvas = () =>
  ({
    beginPath: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    lineTo: vi.fn(),
    moveTo: vi.fn(),
    stroke: vi.fn(),
  }) as unknown as CanvasRenderingContext2D;

function bufferOf(samples: number[]) {
  const getChannelData = vi.fn(() => new Float32Array(samples));
  return {
    buffer: { getChannelData } as unknown as AudioBuffer,
    getChannelData,
  };
}

const draw = (buffer: AudioBuffer, width = 2) =>
  drawEnvelope(canvas(), buffer, "red", width, 10);

describe("[UC-29] a waveform's outline", () => {
  it("holds each column's highest and lowest value", () => {
    const { highs, lows } = scanOutline(
      new Float32Array([0.5, -0.5, 0.25, 1]),
      2,
    );

    expect([...highs]).toEqual([0.5, 1]);
    expect([...lows]).toEqual([-0.5, 0.25]);
  });

  it("[UC-38] spreads the whole sample over the whole width", () => {
    const { highs } = scanOutline(new Float32Array([0, 0.5, 0.75]), 4);
    expect([...highs]).toEqual([0, 0, 0.5, 0.75]);

    // The loud end of a sample that doesn't divide evenly is in the last
    // column, not short of it
    const data = new Float32Array(1100).fill(0.25, 1090);
    expect([...scanOutline(data, 100).highs].indexOf(0.25)).toBe(99);
  });

  it("is flat for a sample with no audio", () => {
    expect([...scanOutline(new Float32Array(0), 2).highs]).toEqual([0, 0]);
  });
});

describe("[Q-01] [UC-29] drawing a sample again", () => {
  beforeEach(() => {
    clearWaveformOutlines();
    vi.mocked(sampleAudioVersion).mockReset();
  });

  it("doesn't scan the same file twice, even decoded again", () => {
    vi.mocked(sampleAudioVersion).mockReturnValue("v1");
    const first = bufferOf([0.5, -0.5]);
    const again = bufferOf([0.5, -0.5]);

    draw(first.buffer);
    draw(again.buffer);

    expect(first.getChannelData).toHaveBeenCalledTimes(1);
    expect(again.getChannelData).not.toHaveBeenCalled();
  });

  it("scans a file that changed, and another width", () => {
    const { buffer, getChannelData } = bufferOf([0.5, -0.5]);

    vi.mocked(sampleAudioVersion).mockReturnValue("v1");
    draw(buffer);
    vi.mocked(sampleAudioVersion).mockReturnValue("v2");
    draw(buffer);
    draw(buffer, 1);

    expect(getChannelData).toHaveBeenCalledTimes(3);
  });

  it("always scans audio that isn't from a known file", () => {
    vi.mocked(sampleAudioVersion).mockReturnValue(undefined);
    const { buffer, getChannelData } = bufferOf([0.5, -0.5]);

    draw(buffer);
    draw(buffer);

    expect(getChannelData).toHaveBeenCalledTimes(2);
  });
});
