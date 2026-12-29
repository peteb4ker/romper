import type { KitWithRelations } from "@romper/shared/db/schema";

import { fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMockKitWithRelations } from "../../../../tests/factories/kit.factory";
import { createMockSample } from "../../../../tests/factories/sample.factory";
import { createMockVoice } from "../../../../tests/factories/voice.factory";
import { TestSettingsProvider } from "../../../../tests/providers/TestSettingsProvider";
import KitEditor from "../KitEditor";

// Mock modules before importing them
vi.mock("../hooks/kit-management/useKitEditorLogic", () => ({
  useKitEditorLogic: vi.fn(),
}));

import { createSlotPlaybackStore } from "../hooks/kit-management/slotPlaybackStore";
// Import after mocking and access the mocked function
import { useKitEditorLogic } from "../hooks/kit-management/useKitEditorLogic";
const mockUseKitEditorLogic = vi.mocked(useKitEditorLogic);

type KitEditorLogic = ReturnType<typeof useKitEditorLogic>;

// Helper to create default mock logic
function createMockLogic(
  overrides: Partial<KitEditorLogic> = {},
): KitEditorLogic {
  const kit = createTestKit();
  const samples = { 1: [], 2: [], 3: [], 4: [] };
  const slotPlayback = createSlotPlaybackStore();
  return {
    flashVoices: new Set(),
    handleInferVoiceNames: vi.fn(),
    handleScanKit: vi.fn(),
    // Kit data from useKitEditorLogic
    kit,
    kitError: null,
    kitLoading: false,
    kitVoicePanels: {
      kit,
      kitName: "TestKit",
      onPlay: vi.fn(),
      onSampleKeyNav: vi.fn(),
      onSampleSelect: vi.fn(),
      onSaveVoiceName: vi.fn(),
      onStop: vi.fn(),
      onWaveformPlayingChange: vi.fn(),
      samples,
      selectedSampleIdx: 0,
      selectedVoice: 1,
      slotPlayback,
    },
    playback: {
      handlePlay: vi.fn(),
      handleSequencerPlay: vi.fn(),
      handleStop: vi.fn(),
      handleVoiceLevelsChange: vi.fn(),
      handleWaveformPlayingChange: vi.fn(),
      isSlotLoaded: vi.fn(() => true),
      letGoOfKit: vi.fn(() => vi.fn()),
      playbackError: null,
      slotPlayback,
    },
    reloadKit: vi.fn(),
    sampleManagement: {
      handleSampleAdd: vi.fn(),
      handleSampleDelete: vi.fn(),
      handleSampleMove: vi.fn(),
    },
    samples,
    scanStatus: { status: "idle" },
    selectedSampleIdx: 0,
    selectedVoice: 1,
    sequencerGridRef: { current: null },
    sequencerOpen: false,
    setSelectedSampleIdx: vi.fn(),
    setSelectedVoice: vi.fn(),
    setSequencerOpen: vi.fn(),
    setStepPattern: vi.fn(),
    stepPattern: Array.from({ length: 4 }, () => Array(16).fill(0)),
    stepPatternB: null,
    toggleEditableMode: vi.fn(),
    toggleFavorite: vi.fn(),
    updateKitAlias: vi.fn(),
    updateVoiceAlias: vi.fn(),
    ...overrides,
  };
}

// The test kit, with its four voices named by `aliases`
function createTestKit(
  overrides: Partial<KitWithRelations> = {},
  aliases: (null | string)[] = [null, null, null, null],
): KitWithRelations {
  return createMockKitWithRelations({
    bank_letter: "T",
    name: "TestKit",
    voices: aliases.map((voice_alias, i) =>
      createMockVoice({
        id: i + 1,
        kit_name: "TestKit",
        voice_alias,
        voice_number: i + 1,
      }),
    ),
    ...overrides,
  });
}

/** The editor for the kit `logic` has open, with these sample names shown */
function editor(
  logic: Partial<KitEditorLogic> = {},
  samples: Record<number, string[]> = { 1: [], 2: [], 3: [], 4: [] },
) {
  const mockLogic = createMockLogic(logic);
  mockUseKitEditorLogic.mockReturnValue(mockLogic);
  const ui = (
    <TestSettingsProvider>
      <KitEditor
        kitName="TestKit"
        onBack={() => {}}
        onMessage={vi.fn()}
        samples={samples}
      />
    </TestSettingsProvider>
  );
  return { mockLogic, ui };
}

describe("KitEditor", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows all four voices, and which have no name", async () => {
    render(editor().ui);

    expect(await screen.findAllByText("No voice name set")).toHaveLength(4);
    for (const voice of [1, 2, 3, 4]) {
      expect(screen.getByTestId(`voice-name-${voice}`)).toBeInTheDocument();
    }
  });

  it("shows the kit's voice names", async () => {
    const names = ["Kick", "Snare", "Hat", "Tom"];
    render(editor({ kit: createTestKit({}, names) }).ui);

    expect(await screen.findByTestId("voice-name-1")).toHaveTextContent("Kick");
    names.forEach((name, i) => {
      expect(screen.getByTestId(`voice-name-${i + 1}`)).toHaveTextContent(name);
    });
  });

  it("edits an editable kit, and turns editing off from the header", () => {
    const { mockLogic, ui } = editor({
      kit: createTestKit({ editable: true }),
    });
    render(ui);

    expect(screen.getByText("Editable")).toBeInTheDocument();
    expect(screen.getAllByTitle("Edit voice name")).toHaveLength(4);

    fireEvent.click(
      screen.getByRole("button", { name: /disable editable mode/i }),
    );
    expect(mockLogic.toggleEditableMode).toHaveBeenCalledOnce();
  });

  it.each([
    ["a kit that isn't editable", createTestKit({ editable: false })],
    ["a kit that hasn't loaded", null],
  ])("shows %s as locked, with nothing to edit", (_label, kit) => {
    render(editor({ kit }).ui);

    expect(screen.getByText("Locked")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /enable editable mode/i }),
    ).toHaveClass("bg-border-strong");
    expect(screen.queryByTitle("Edit voice name")).toBeNull();
  });

  it("follows the kit when it becomes editable", () => {
    const { rerender } = render(
      editor({ kit: createTestKit({ editable: false }) }).ui,
    );
    expect(screen.getByText("Locked")).toBeInTheDocument();

    rerender(editor({ kit: createTestKit({ editable: true }) }).ui);
    expect(screen.getByText("Editable")).toBeInTheDocument();
  });

  describe("[UC-05] the missing-files notice's Scan kit (#821)", () => {
    const missingKit = (editable: boolean) =>
      createTestKit({
        editable,
        samples: [
          createMockSample({
            filename: "kick.wav",
            kit_name: "TestKit",
            slot_number: 0,
            source_path: "/src/kick.wav",
            source_status: "missing",
            voice_number: 1,
          }),
        ],
      });

    /** Clicks the notice's Scan kit, and returns the mocked logic */
    async function scanFromNotice(logic: Partial<KitEditorLogic>) {
      const { mockLogic, ui } = editor(logic, {
        1: ["kick.wav"],
        2: [],
        3: [],
        4: [],
      });
      render(ui);
      const notice = await screen.findByTestId("kit-missing-files-notice");
      fireEvent.click(
        within(notice).getByRole("button", { name: "Scan kit TestKit" }),
      );
      return mockLogic;
    }

    it.each([
      ["a read-only kit", false],
      ["an editable kit", true],
    ])(
      "rescans %s from the notice, not just names its voices",
      async (_, editable) => {
        const logic = await scanFromNotice({ kit: missingKit(editable) });

        expect(logic.handleScanKit).toHaveBeenCalledTimes(1);
        expect(logic.handleInferVoiceNames).not.toHaveBeenCalled();
      },
    );

    it("waits while a rescan runs", async () => {
      const logic = await scanFromNotice({
        kit: missingKit(false),
        scanStatus: { status: "scanning" },
      });

      expect(logic.handleScanKit).not.toHaveBeenCalled();
    });
  });
});
