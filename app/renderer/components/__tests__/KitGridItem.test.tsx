import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMockKitWithRelations } from "../../../../tests/factories/kit.factory";
import { createMockSample } from "../../../../tests/factories/sample.factory";
import { createStoreCheckFinding } from "../../../../tests/factories/storeCheck.factory";
import { createMockVoice } from "../../../../tests/factories/voice.factory";
import { storeCheckStore } from "../hooks/kit-management/storeCheckStore";
import KitGridItem from "../KitGridItem";

type ItemProps = React.ComponentProps<typeof KitGridItem>;

// Mock dependencies
vi.mock("@romper/shared/kitUtilsShared", () => ({
  toCapitalCase: vi.fn((str) => {
    if (!str) return "";
    return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
  }),
}));

vi.mock("../hooks/kit-management/useKitItem", () => ({
  useKitItem: vi.fn(() => ({
    iconLabel: "Test Icon",
    iconType: "drum",
  })),
}));

vi.mock("../shared/kitItemUtils", () => ({
  extractVoiceNames: vi.fn(() => ({
    1: "kick",
    2: "snare",
    3: "hihat",
    4: "percussion",
  })),
}));

import { extractVoiceNames } from "../shared/kitItemUtils";
const mockExtractVoiceNames = vi.mocked(extractVoiceNames);

describe("KitGridItem", () => {
  const defaultProps = {
    isSelected: false,
    isValid: true,
    kit: "A0",
    kitData: createMockKitWithRelations({
      editable: false,
      is_favorite: false,
      modified_since_sync: false,
      name: "A0",
    }),
    onDuplicate: vi.fn<ItemProps["onDuplicate"]>(),
    onSelect: vi.fn<ItemProps["onSelect"]>(),
    sampleCounts: [4, 3, 2, 1] satisfies ItemProps["sampleCounts"],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("[UC-30] Preview button", () => {
    const beat = [1, 2, 3, 4].map(() => new Array<number>(16).fill(127));
    const withBeat = createMockKitWithRelations({
      name: "A0",
      samples: [createMockSample({ slot_number: 0, voice_number: 1 })],
      step_pattern: beat,
    });

    it("plays the kit's beat without opening the kit", async () => {
      const onPreview = vi.fn();
      render(
        <KitGridItem
          {...defaultProps}
          kitData={withBeat}
          onPreview={onPreview}
        />,
      );
      await userEvent.click(screen.getByTitle("Preview kit"));
      expect(onPreview).toHaveBeenCalledWith("A0");
      expect(defaultProps.onSelect).not.toHaveBeenCalled();
    });

    it("becomes a stop button while it plays", () => {
      render(
        <KitGridItem
          {...defaultProps}
          isPreviewing
          kitData={withBeat}
          onPreview={vi.fn()}
        />,
      );
      expect(screen.getByTitle("Stop preview")).toBeInTheDocument();
    });

    it("isn't there for a kit without a beat", () => {
      render(<KitGridItem {...defaultProps} onPreview={vi.fn()} />);
      expect(screen.queryByTestId("preview-kit-button")).toBeNull();
    });
  });

  describe("Rendering", () => {
    it("renders kit name and basic structure", () => {
      render(<KitGridItem {...defaultProps} />);

      expect(screen.getByText("A0")).toBeInTheDocument();
    });

    it("renders with proper data attributes", () => {
      render(<KitGridItem {...defaultProps} />);

      const container = screen.getByTestId("kit-item-A0");
      expect(container).toHaveAttribute("data-kit", "A0");
      expect(container).toHaveAttribute("aria-label", "Kit A0 - 10 samples");
    });

    it("applies consistent card styling for all states", () => {
      render(<KitGridItem {...defaultProps} />);

      const container = screen.getByTestId("kit-item-A0");
      expect(container).toHaveClass("border-border-subtle");
    });

    it("applies invalid styling when isValid is false", () => {
      render(<KitGridItem {...defaultProps} isValid={false} />);

      const container = screen.getByTestId("kit-item-A0");
      expect(container).toHaveClass("border-accent-danger");
    });
  });

  describe("[UC-08] Status icons", () => {
    it("shows lock icon for factory (read-only) kits", () => {
      render(<KitGridItem {...defaultProps} />);

      const lock = screen.getByTestId("lock-icon");
      expect(lock).toBeInTheDocument();
      expect(lock).toHaveAttribute("title", "Factory kit (read-only)");
    });

    it("does not show lock icon for editable kits", () => {
      const props = {
        ...defaultProps,
        kitData: {
          ...defaultProps.kitData,
          editable: true,
        },
      };
      render(<KitGridItem {...props} />);

      expect(screen.queryByTestId("lock-icon")).not.toBeInTheDocument();
    });

    it("does not show lock icon for invalid kits", () => {
      render(<KitGridItem {...defaultProps} isValid={false} />);

      expect(screen.queryByTestId("lock-icon")).not.toBeInTheDocument();
    });

    it("[UC-11] marks modified/unsynced kits", () => {
      const props = {
        ...defaultProps,
        kitData: {
          ...defaultProps.kitData,
          modified_since_sync: true,
        },
      };
      render(<KitGridItem {...props} />);

      expect(
        screen.getByTitle("Changed since it was last written to the card"),
      ).toBeInTheDocument();
    });

    it("does not mark a kit that is not modified", () => {
      render(<KitGridItem {...defaultProps} />);

      expect(
        screen.queryByTitle("Changed since it was last written to the card"),
      ).not.toBeInTheDocument();
    });
  });

  describe("Selection state", () => {
    it("sets aria-selected and tabindex when selected", () => {
      render(<KitGridItem {...defaultProps} isSelected={true} />);

      const container = screen.getByTestId("kit-item-A0");
      expect(container).toHaveAttribute("aria-selected", "true");
      expect(container).toHaveAttribute("tabindex", "0");
    });

    it("sets aria-selected false and tabindex -1 when not selected", () => {
      render(<KitGridItem {...defaultProps} isSelected={false} />);

      const container = screen.getByTestId("kit-item-A0");
      expect(container).toHaveAttribute("aria-selected", "false");
      expect(container).toHaveAttribute("tabindex", "-1");
    });
  });

  describe("[UC-10] Favorite button", () => {
    it("renders favorite button for valid kits when onToggleFavorite is provided", () => {
      const mockOnToggleFavorite = vi.fn();
      render(
        <KitGridItem
          {...defaultProps}
          onToggleFavorite={mockOnToggleFavorite}
        />,
      );

      const favoriteButton = screen.getByTitle("Add to favorites");
      expect(favoriteButton).toBeInTheDocument();
    });

    it("calls onToggleFavorite when favorite button is clicked", () => {
      const mockOnToggleFavorite = vi.fn();
      render(
        <KitGridItem
          {...defaultProps}
          onToggleFavorite={mockOnToggleFavorite}
        />,
      );

      const favoriteButton = screen.getByTitle("Add to favorites");
      fireEvent.click(favoriteButton);

      expect(mockOnToggleFavorite).toHaveBeenCalledWith("A0");
    });

    it("stops propagation when favorite button is clicked", () => {
      const mockOnSelect = vi.fn();
      const mockOnToggleFavorite = vi.fn();
      render(
        <KitGridItem
          {...defaultProps}
          onSelect={mockOnSelect}
          onToggleFavorite={mockOnToggleFavorite}
        />,
      );

      const favoriteButton = screen.getByTitle("Add to favorites");
      fireEvent.click(favoriteButton);

      expect(mockOnToggleFavorite).toHaveBeenCalledTimes(1);
      expect(mockOnSelect).not.toHaveBeenCalled();
    });

    it("shows correct visual state when kit is favorited", () => {
      const mockOnToggleFavorite = vi.fn();
      const props = {
        ...defaultProps,
        kitData: {
          ...defaultProps.kitData,
          is_favorite: true,
        },
        onToggleFavorite: mockOnToggleFavorite,
      };
      render(<KitGridItem {...props} />);

      const favoriteButton = screen.getByTitle("Remove from favorites");
      expect(favoriteButton).toBeInTheDocument();
      expect(favoriteButton).toHaveClass("!text-accent-favorite");
    });

    it("does not render favorite button when onToggleFavorite is not provided", () => {
      render(<KitGridItem {...defaultProps} />);

      expect(screen.queryByTitle("Add to favorites")).not.toBeInTheDocument();
      expect(
        screen.queryByTitle("Remove from favorites"),
      ).not.toBeInTheDocument();
    });

    it("renders favorite button for invalid kits when onToggleFavorite is provided", () => {
      const mockOnToggleFavorite = vi.fn();
      render(
        <KitGridItem
          {...defaultProps}
          isValid={false}
          onToggleFavorite={mockOnToggleFavorite}
        />,
      );

      expect(screen.getByTitle("Add to favorites")).toBeInTheDocument();
    });

    it("prioritizes isFavorite prop over kitData.is_favorite", () => {
      const mockOnToggleFavorite = vi.fn();
      const props = {
        ...defaultProps,
        isFavorite: true,
        kitData: {
          ...defaultProps.kitData,
          is_favorite: false,
        },
        onToggleFavorite: mockOnToggleFavorite,
      };
      render(<KitGridItem {...props} />);

      const favoriteButton = screen.getByTitle("Remove from favorites");
      expect(favoriteButton).toBeInTheDocument();
      expect(favoriteButton).toHaveClass("!text-accent-favorite");
    });

    it("falls back to kitData.is_favorite when isFavorite prop is undefined", () => {
      const mockOnToggleFavorite = vi.fn();
      const props = {
        ...defaultProps,
        isFavorite: undefined,
        kitData: {
          ...defaultProps.kitData,
          is_favorite: true,
        },
        onToggleFavorite: mockOnToggleFavorite,
      };
      render(<KitGridItem {...props} />);

      const favoriteButton = screen.getByTitle("Remove from favorites");
      expect(favoriteButton).toBeInTheDocument();
      expect(favoriteButton).toHaveClass("!text-accent-favorite");
    });

    it("uses false as default when both isFavorite prop and kitData.is_favorite are undefined", () => {
      const mockOnToggleFavorite = vi.fn();
      const props = {
        ...defaultProps,
        isFavorite: undefined,
        kitData: undefined,
        onToggleFavorite: mockOnToggleFavorite,
      };
      render(<KitGridItem {...props} />);

      const favoriteButton = screen.getByTitle("Add to favorites");
      expect(favoriteButton).toBeInTheDocument();
      expect(favoriteButton).not.toHaveClass("!text-accent-favorite");
    });

    it("handles explicit false isFavorite prop correctly", () => {
      const mockOnToggleFavorite = vi.fn();
      const props = {
        ...defaultProps,
        isFavorite: false,
        kitData: {
          ...defaultProps.kitData,
          is_favorite: true,
        },
        onToggleFavorite: mockOnToggleFavorite,
      };
      render(<KitGridItem {...props} />);

      const favoriteButton = screen.getByTitle("Add to favorites");
      expect(favoriteButton).toBeInTheDocument();
      expect(favoriteButton).not.toHaveClass("!text-accent-favorite");
    });
  });

  describe("Duplicate button", () => {
    it("renders duplicate button for valid kits", () => {
      render(<KitGridItem {...defaultProps} />);

      const duplicateButton = screen.getByTitle("Duplicate kit");
      expect(duplicateButton).toBeInTheDocument();
    });

    it("calls onDuplicate when duplicate button is clicked", () => {
      const mockOnDuplicate = vi.fn();
      render(<KitGridItem {...defaultProps} onDuplicate={mockOnDuplicate} />);

      const duplicateButton = screen.getByTitle("Duplicate kit");
      fireEvent.click(duplicateButton);

      expect(mockOnDuplicate).toHaveBeenCalledTimes(1);
    });

    it("stops propagation when duplicate button is clicked", () => {
      const mockOnSelect = vi.fn();
      const mockOnDuplicate = vi.fn();
      render(
        <KitGridItem
          {...defaultProps}
          onDuplicate={mockOnDuplicate}
          onSelect={mockOnSelect}
        />,
      );

      const duplicateButton = screen.getByTitle("Duplicate kit");
      fireEvent.click(duplicateButton);

      expect(mockOnDuplicate).toHaveBeenCalledTimes(1);
      expect(mockOnSelect).not.toHaveBeenCalled();
    });

    it("does not render duplicate button for invalid kits", () => {
      render(<KitGridItem {...defaultProps} isValid={false} />);

      expect(screen.queryByTitle("Duplicate kit")).not.toBeInTheDocument();
    });
  });

  describe("[UC-08] Voice channel strip", () => {
    it("renders voice counts with names", () => {
      render(<KitGridItem {...defaultProps} />);

      // Check voice alias names are rendered
      expect(screen.getByText("Kick")).toBeInTheDocument();
      expect(screen.getByText("Snare")).toBeInTheDocument();
      expect(screen.getByText("Hihat")).toBeInTheDocument();
      expect(screen.getByText("Percussion")).toBeInTheDocument();

      // Check counts are rendered
      expect(screen.getByText("4")).toBeInTheDocument();
      expect(screen.getByText("3")).toBeInTheDocument();
      expect(screen.getByText("2")).toBeInTheDocument();
      expect(screen.getByText("1")).toBeInTheDocument();
    });

    it("dims empty voices (0 samples)", () => {
      const props = {
        ...defaultProps,
        sampleCounts: [0, 3, 2, 1] satisfies ItemProps["sampleCounts"],
      };
      render(<KitGridItem {...props} />);

      const countText = screen.getByText("0");
      expect(countText).toHaveClass("text-text-tertiary");
    });

    it("makes full voices bold (12 samples)", () => {
      const props = {
        ...defaultProps,
        sampleCounts: [12, 3, 2, 1] satisfies ItemProps["sampleCounts"],
      };
      render(<KitGridItem {...props} />);

      const countText = screen.getByText("12");
      expect(countText).toHaveClass("text-text-primary", "font-semibold");
    });

    it("keeps partial voices plain", () => {
      render(<KitGridItem {...defaultProps} />);

      const countText = screen.getByText("3");
      expect(countText).toHaveClass("text-text-secondary");
    });

    it("does not render voice strip for invalid kits", () => {
      render(<KitGridItem {...defaultProps} isValid={false} />);

      expect(screen.queryByText("Kick")).not.toBeInTheDocument();
    });

    it("handles missing voice names gracefully with empty placeholder", () => {
      mockExtractVoiceNames.mockReturnValue({});

      render(<KitGridItem {...defaultProps} />);

      // Should still render counts
      expect(screen.getByText("4")).toBeInTheDocument();
      expect(screen.getByText("3")).toBeInTheDocument();
      expect(screen.getByText("2")).toBeInTheDocument();
      expect(screen.getByText("1")).toBeInTheDocument();

      // Tooltips should not have voice names
      expect(screen.getByTitle("Voice 1: 4 samples")).toBeInTheDocument();
      expect(screen.getByTitle("Voice 2: 3 samples")).toBeInTheDocument();
      expect(screen.getByTitle("Voice 3: 2 samples")).toBeInTheDocument();
      expect(screen.getByTitle("Voice 4: 1 samples")).toBeInTheDocument();
    });
  });

  describe("Event handling", () => {
    it("calls onSelect when kit is clicked", () => {
      const mockOnSelect = vi.fn();
      render(<KitGridItem {...defaultProps} onSelect={mockOnSelect} />);

      const container = screen.getByTestId("kit-item-A0");
      fireEvent.click(container);

      expect(mockOnSelect).toHaveBeenCalledTimes(1);
    });

    it("calls onSelect when Enter key is pressed", () => {
      const mockOnSelect = vi.fn();
      render(<KitGridItem {...defaultProps} onSelect={mockOnSelect} />);

      const container = screen.getByTestId("kit-item-A0");
      fireEvent.keyDown(container, { key: "Enter" });

      expect(mockOnSelect).toHaveBeenCalledTimes(1);
    });

    it("calls onSelect when Space key is pressed", () => {
      const mockOnSelect = vi.fn();
      render(<KitGridItem {...defaultProps} onSelect={mockOnSelect} />);

      const container = screen.getByTestId("kit-item-A0");
      fireEvent.keyDown(container, { key: " " });

      expect(mockOnSelect).toHaveBeenCalledTimes(1);
    });

    it("does not call onSelect for other keys", () => {
      const mockOnSelect = vi.fn();
      render(<KitGridItem {...defaultProps} onSelect={mockOnSelect} />);

      const container = screen.getByTestId("kit-item-A0");
      fireEvent.keyDown(container, { key: "Tab" });

      expect(mockOnSelect).not.toHaveBeenCalled();
    });
  });

  describe("Accessibility", () => {
    it("has proper ARIA attributes", () => {
      render(<KitGridItem {...defaultProps} />);

      const container = screen.getByTestId("kit-item-A0");
      expect(container).toHaveAttribute("role", "gridcell");
      expect(container).toHaveAttribute("aria-label", "Kit A0 - 10 samples");
      expect(container).toHaveAttribute("aria-selected", "false");
    });

    it("has proper focus attributes", () => {
      render(<KitGridItem {...defaultProps} />);

      const container = screen.getByTestId("kit-item-A0");
      expect(container).toHaveClass(
        "focus:outline-none",
        "focus-visible:ring-2",
      );
    });

    it("calculates aria-label correctly for invalid kits", () => {
      render(<KitGridItem {...defaultProps} isValid={false} />);

      const container = screen.getByTestId("kit-item-A0");
      expect(container).toHaveAttribute("aria-label", "Kit A0 - Invalid kit");
    });

    it("has proper voice tooltips with voice names", () => {
      mockExtractVoiceNames.mockReturnValue({
        1: "kick",
        2: "snare",
        3: "hihat",
        4: "percussion",
      });

      render(<KitGridItem {...defaultProps} />);

      expect(
        screen.getByTitle("Voice 1: 4 samples (kick)"),
      ).toBeInTheDocument();
      expect(
        screen.getByTitle("Voice 2: 3 samples (snare)"),
      ).toBeInTheDocument();
      expect(
        screen.getByTitle("Voice 3: 2 samples (hihat)"),
      ).toBeInTheDocument();
      expect(
        screen.getByTitle("Voice 4: 1 samples (percussion)"),
      ).toBeInTheDocument();
    });
  });

  describe("Forward ref", () => {
    it("forwards ref correctly", () => {
      const ref = React.createRef<HTMLDivElement>();
      render(<KitGridItem {...defaultProps} ref={ref} />);

      expect(ref.current).toBeInTheDocument();
      expect(ref.current?.tagName).toBe("DIV");
    });
  });

  describe("Sample count calculations", () => {
    it("calculates total samples correctly", () => {
      const props = {
        ...defaultProps,
        sampleCounts: [5, 7, 3, 2] satisfies ItemProps["sampleCounts"],
      };
      render(<KitGridItem {...props} />);

      const container = screen.getByTestId("kit-item-A0");
      expect(container).toHaveAttribute("aria-label", "Kit A0 - 17 samples");
    });

    it("handles undefined sample counts", () => {
      const props = {
        ...defaultProps,
        sampleCounts: undefined,
      };
      render(<KitGridItem {...props} />);

      const container = screen.getByTestId("kit-item-A0");
      expect(container).toHaveAttribute("aria-label", "Kit A0 - 0 samples");
    });
  });

  describe("[UC-09] Search match indicators", () => {
    it("renders artist badge when searchMatch has matched artist", () => {
      const props = {
        ...defaultProps,
        kitData: {
          ...defaultProps.kitData,
          searchMatch: {
            matchedArtist: "Test Artist",
            matchedOn: ["artist"],
            matchedSamples: [],
            matchedVoices: [],
          },
        },
      };
      render(<KitGridItem {...props} />);

      expect(screen.getByTestId("icon-music-note")).toBeInTheDocument();
      expect(screen.getByText(/Test Artist/)).toBeInTheDocument();
    });

    it("highlights matched portion of alias inline instead of showing badge", () => {
      const props = {
        ...defaultProps,
        kitData: {
          ...defaultProps.kitData,
          alias: "My Custom Kit",
          searchMatch: {
            matchedAlias: "My Custom Kit",
            matchedOn: ["alias"],
            matchedSamples: [],
            matchedVoices: [],
            searchTerm: "custom",
          },
        },
      };
      render(<KitGridItem {...props} />);

      // No alias badge
      expect(screen.queryByTestId("icon-tag")).not.toBeInTheDocument();
      // Alias text still visible with highlighted portion
      const highlighted = screen.getByText("Custom");
      expect(highlighted.tagName).toBe("MARK");
      expect(highlighted).toHaveClass(
        "bg-accent-primary/25",
        "text-accent-primary",
      );
    });

    it("does not render sample badge (samples shown in voice strip instead)", () => {
      const props = {
        ...defaultProps,
        kitData: {
          ...defaultProps.kitData,
          searchMatch: {
            matchedOn: ["sample"],
            matchedSamples: ["kick_001.wav"],
            matchedSamplesByVoice: { 1: ["kick_001.wav"] },
            matchedVoices: [],
          },
        },
      };
      render(<KitGridItem {...props} />);

      expect(screen.queryByTestId("icon-file-audio")).not.toBeInTheDocument();
    });

    it("does not render search badges when no searchMatch data", () => {
      render(<KitGridItem {...defaultProps} />);

      expect(screen.queryByTestId("icon-music-note")).not.toBeInTheDocument();
    });

    it("does not render search badges when kit is invalid", () => {
      const props = {
        ...defaultProps,
        isValid: false,
        kitData: {
          ...defaultProps.kitData,
          searchMatch: {
            matchedArtist: "Test",
            matchedOn: ["artist"],
            matchedSamples: [],
            matchedVoices: [],
          },
        },
      };
      render(<KitGridItem {...props} />);

      expect(screen.queryByTestId("icon-music-note")).not.toBeInTheDocument();
    });
  });

  describe("Voice strip with search matches", () => {
    it("shows matched filenames in corresponding voice columns", () => {
      const props = {
        ...defaultProps,
        kitData: {
          ...defaultProps.kitData,
          searchMatch: {
            matchedOn: ["sample:kick_001.wav"],
            matchedSamples: ["kick_001.wav"],
            matchedSamplesByVoice: { 1: ["kick_001.wav"] },
            matchedVoices: [],
          },
        },
      };
      render(<KitGridItem {...props} />);

      const matchContainer = screen.getByTestId("voice-1-matches");
      expect(matchContainer).toBeInTheDocument();
      expect(screen.getByText("kick_001")).toBeInTheDocument();
    });

    it("strips file extensions from displayed filenames", () => {
      const props = {
        ...defaultProps,
        kitData: {
          ...defaultProps.kitData,
          searchMatch: {
            matchedOn: ["sample:snare_hit.wav"],
            matchedSamples: ["snare_hit.wav"],
            matchedSamplesByVoice: { 2: ["snare_hit.wav"] },
            matchedVoices: [],
          },
        },
      };
      render(<KitGridItem {...props} />);

      expect(screen.getByText("snare_hit")).toBeInTheDocument();
      expect(screen.queryByText("snare_hit.wav")).not.toBeInTheDocument();
    });

    it("dims non-matching voice columns", () => {
      const props = {
        ...defaultProps,
        kitData: {
          ...defaultProps.kitData,
          searchMatch: {
            matchedOn: ["sample:kick_001.wav"],
            matchedSamples: ["kick_001.wav"],
            matchedSamplesByVoice: { 1: ["kick_001.wav"] },
            matchedVoices: [],
          },
        },
      };
      render(<KitGridItem {...props} />);

      // Voice 2 (snare) should be dimmed since no matches
      const voice2 = screen.getByTitle("Voice 2: 3 samples (snare)");
      expect(voice2).toHaveClass("opacity-30");
    });

    it("shows multiple matched filenames in a voice column", () => {
      const props = {
        ...defaultProps,
        kitData: {
          ...defaultProps.kitData,
          searchMatch: {
            matchedOn: ["sample:kick_001.wav", "sample:kick_002.wav"],
            matchedSamples: ["kick_001.wav", "kick_002.wav"],
            matchedSamplesByVoice: { 1: ["kick_001.wav", "kick_002.wav"] },
            matchedVoices: [],
          },
        },
      };
      render(<KitGridItem {...props} />);

      expect(screen.getByText("kick_001")).toBeInTheDocument();
      expect(screen.getByText("kick_002")).toBeInTheDocument();
    });

    it("shows normal counts when no matchedSamplesByVoice", () => {
      const props = {
        ...defaultProps,
        kitData: {
          ...defaultProps.kitData,
          searchMatch: {
            matchedOn: ["name"],
            matchedSamples: [],
            matchedVoices: [],
          },
        },
      };
      render(<KitGridItem {...props} />);

      // Normal voice counts should still display
      expect(screen.getByText("4")).toBeInTheDocument();
      expect(screen.getByText("3")).toBeInTheDocument();
    });

    it("hides counts for non-matching voices when voice matches exist", () => {
      const props = {
        ...defaultProps,
        kitData: {
          ...defaultProps.kitData,
          searchMatch: {
            matchedOn: ["sample:kick_001.wav"],
            matchedSamples: ["kick_001.wav"],
            matchedSamplesByVoice: { 1: ["kick_001.wav"] },
            matchedVoices: [],
          },
        },
      };
      render(<KitGridItem {...props} />);

      // Voice 1 shows filename, not count
      expect(screen.getByText("kick_001")).toBeInTheDocument();
      // Voices 2-4 should not show their counts (3, 2, 1)
      expect(screen.queryByText("3")).not.toBeInTheDocument();
      expect(screen.queryByText("2")).not.toBeInTheDocument();
      expect(screen.queryByText("1")).not.toBeInTheDocument();
    });

    it("shows 'Voice N' fallback label when no voice alias during search", () => {
      mockExtractVoiceNames.mockReturnValue({});

      const props = {
        ...defaultProps,
        kitData: {
          ...defaultProps.kitData,
          searchMatch: {
            matchedOn: ["sample:kick_001.wav"],
            matchedSamples: ["kick_001.wav"],
            matchedSamplesByVoice: { 1: ["kick_001.wav"] },
            matchedVoices: [],
          },
        },
      };
      render(<KitGridItem {...props} />);

      expect(screen.getByText("Voice 1")).toBeInTheDocument();
      expect(screen.getByText("Voice 2")).toBeInTheDocument();
      expect(screen.getByText("Voice 3")).toBeInTheDocument();
      expect(screen.getByText("Voice 4")).toBeInTheDocument();
    });
  });

  describe("Stereo indicator", () => {
    it("should show stereo icon when kit has stereo-linked voices", () => {
      render(
        <KitGridItem
          {...defaultProps}
          kitData={{
            ...defaultProps.kitData,
            voices: [
              createMockVoice({
                id: 1,
                kit_name: "A0",
                stereo_mode: true,
                voice_alias: null,
                voice_number: 1,
              }),
              createMockVoice({
                id: 2,
                kit_name: "A0",
                stereo_mode: false,
                voice_alias: null,
                voice_number: 2,
              }),
            ],
          }}
        />,
      );

      expect(screen.getByTestId("stereo-indicator")).toBeInTheDocument();
    });

    it("should highlight stereo icon when search matches stereo", () => {
      render(
        <KitGridItem
          {...defaultProps}
          kitData={{
            ...defaultProps.kitData,
            searchMatch: {
              matchedOn: ["stereo"],
              matchedSamples: [],
              matchedVoices: [],
              searchTerm: "stereo",
            },
            voices: [
              createMockVoice({
                id: 1,
                kit_name: "A0",
                stereo_mode: true,
                voice_alias: null,
                voice_number: 1,
              }),
            ],
          }}
        />,
      );

      const indicator = screen.getByTestId("stereo-indicator");
      expect(indicator.className).toContain("text-accent-primary");
    });

    it("should not show stereo icon when no voices have stereo_mode", () => {
      render(
        <KitGridItem
          {...defaultProps}
          kitData={{
            ...defaultProps.kitData,
            voices: [
              createMockVoice({
                id: 1,
                kit_name: "A0",
                stereo_mode: false,
                voice_alias: null,
                voice_number: 1,
              }),
            ],
          }}
        />,
      );

      expect(screen.queryByTestId("stereo-indicator")).not.toBeInTheDocument();
    });
  });

  describe("[UC-16] Delete popover", () => {
    const editableProps = {
      ...defaultProps,
      kitData: {
        ...defaultProps.kitData,
        editable: true,
        locked: false,
      },
      onDeleteKit: vi
        .fn<NonNullable<ItemProps["onDeleteKit"]>>()
        .mockResolvedValue(undefined),
      onRequestDeleteSummary: vi
        .fn<NonNullable<ItemProps["onRequestDeleteSummary"]>>()
        .mockResolvedValue({ locked: false, sampleCount: 3 }),
    };

    it("renders delete button for editable, unlocked, valid kits", () => {
      render(<KitGridItem {...editableProps} />);
      expect(screen.getByTestId("delete-kit-button")).toBeInTheDocument();
    });

    it("does not render delete button for locked kits", () => {
      render(
        <KitGridItem
          {...editableProps}
          kitData={{ ...editableProps.kitData, locked: true }}
        />,
      );
      expect(screen.queryByTestId("delete-kit-button")).not.toBeInTheDocument();
    });

    it("does not render delete button for non-editable kits", () => {
      render(
        <KitGridItem
          {...editableProps}
          kitData={{ ...editableProps.kitData, editable: false }}
        />,
      );
      expect(screen.queryByTestId("delete-kit-button")).not.toBeInTheDocument();
    });

    it("opens delete popover after requesting summary", async () => {
      render(<KitGridItem {...editableProps} />);
      fireEvent.click(screen.getByTestId("delete-kit-button"));

      expect(editableProps.onRequestDeleteSummary).toHaveBeenCalledWith("A0");
      // Wait for the popover to appear
      const confirmBtn = await screen.findByTestId("confirm-delete-button");
      expect(confirmBtn).toBeInTheDocument();
      expect(screen.getByText("Delete kit A0?")).toBeInTheDocument();
    });

    it("shows sample count in delete popover", async () => {
      render(<KitGridItem {...editableProps} />);
      fireEvent.click(screen.getByTestId("delete-kit-button"));

      await screen.findByTestId("confirm-delete-button");
      expect(
        screen.getByText(/3 sample references will be removed/),
      ).toBeInTheDocument();
    });

    it("shows singular 'reference' for 1 sample", async () => {
      const props = {
        ...editableProps,
        onRequestDeleteSummary: vi
          .fn<NonNullable<ItemProps["onRequestDeleteSummary"]>>()
          .mockResolvedValue({ locked: false, sampleCount: 1 }),
      };
      render(<KitGridItem {...props} />);
      fireEvent.click(screen.getByTestId("delete-kit-button"));

      await screen.findByTestId("confirm-delete-button");
      expect(
        screen.getByText(/1 sample reference will be removed/),
      ).toBeInTheDocument();
    });

    it("shows safe-to-remove message for 0 samples", async () => {
      const props = {
        ...editableProps,
        onRequestDeleteSummary: vi
          .fn<NonNullable<ItemProps["onRequestDeleteSummary"]>>()
          .mockResolvedValue({ locked: false, sampleCount: 0 }),
      };
      render(<KitGridItem {...props} />);
      fireEvent.click(screen.getByTestId("delete-kit-button"));

      await screen.findByTestId("confirm-delete-button");
      expect(
        screen.getByText("No samples. Safe to remove."),
      ).toBeInTheDocument();
    });

    it("does not open popover when summary returns null (locked)", async () => {
      const props = {
        ...editableProps,
        onRequestDeleteSummary: vi
          .fn<NonNullable<ItemProps["onRequestDeleteSummary"]>>()
          .mockResolvedValue(null),
      };
      render(<KitGridItem {...props} />);
      fireEvent.click(screen.getByTestId("delete-kit-button"));

      // Wait a tick for the async handler to complete
      await new Promise((r) => setTimeout(r, 0));
      expect(
        screen.queryByTestId("confirm-delete-button"),
      ).not.toBeInTheDocument();
    });

    it("calls onDeleteKit when confirm is clicked", async () => {
      render(<KitGridItem {...editableProps} />);
      fireEvent.click(screen.getByTestId("delete-kit-button"));

      const confirmBtn = await screen.findByTestId("confirm-delete-button");
      fireEvent.click(confirmBtn);

      // Exit animation delay (250ms) before onDeleteKit is called
      await vi.waitFor(() => {
        expect(editableProps.onDeleteKit).toHaveBeenCalledWith("A0");
      });
    });

    it("closes popover after successful deletion", async () => {
      render(<KitGridItem {...editableProps} />);
      fireEvent.click(screen.getByTestId("delete-kit-button"));

      const confirmBtn = await screen.findByTestId("confirm-delete-button");
      fireEvent.click(confirmBtn);

      // Popover closes immediately, then exit animation plays
      await vi.waitFor(() => {
        expect(
          screen.queryByTestId("confirm-delete-button"),
        ).not.toBeInTheDocument();
      });
    });

    it("rolls back the exit animation when deletion fails", async () => {
      const failingProps = {
        ...editableProps,
        onDeleteKit: vi
          .fn<NonNullable<ItemProps["onDeleteKit"]>>()
          .mockRejectedValue(new Error("DB locked")),
      };
      const { container } = render(<KitGridItem {...failingProps} />);
      fireEvent.click(screen.getByTestId("delete-kit-button"));

      const confirmBtn = await screen.findByTestId("confirm-delete-button");
      fireEvent.click(confirmBtn);

      await vi.waitFor(() => {
        expect(failingProps.onDeleteKit).toHaveBeenCalledWith("A0");
      });

      // The card must NOT remain in its exiting state — the rollback branch
      // (previously dead because deleteKitDirect swallowed the rejection)
      // clears the exit animation so the kit reappears.
      await vi.waitFor(() => {
        expect(container.querySelector(".animate-kit-exit")).toBeNull();
      });
    });

    it("closes popover when cancel is clicked", async () => {
      render(<KitGridItem {...editableProps} />);
      fireEvent.click(screen.getByTestId("delete-kit-button"));

      await screen.findByTestId("confirm-delete-button");
      fireEvent.click(screen.getByText("Cancel"));

      expect(
        screen.queryByTestId("confirm-delete-button"),
      ).not.toBeInTheDocument();
    });

    it("falls back to onDelete when onRequestDeleteSummary is not provided", () => {
      const mockOnDelete = vi.fn();
      render(
        <KitGridItem
          {...defaultProps}
          kitData={{ ...defaultProps.kitData, editable: true, locked: false }}
          onDelete={mockOnDelete}
        />,
      );
      fireEvent.click(screen.getByTestId("delete-kit-button"));
      expect(mockOnDelete).toHaveBeenCalledTimes(1);
    });
  });

  describe("[UC-15] Duplicate popover", () => {
    const duplicateProps = {
      ...defaultProps,
      onDuplicateKit: vi
        .fn<NonNullable<ItemProps["onDuplicateKit"]>>()
        .mockResolvedValue({}),
    };

    it("opens duplicate popover when button is clicked with onDuplicateKit", () => {
      render(<KitGridItem {...duplicateProps} />);
      fireEvent.click(screen.getByTitle("Duplicate kit"));

      expect(screen.getByTestId("duplicate-dest-input")).toBeInTheDocument();
      expect(screen.getByText("Duplicate A0 to:")).toBeInTheDocument();
    });

    it("[Q-06] focuses the destination field as the popover opens", () => {
      render(<KitGridItem {...duplicateProps} />);
      fireEvent.click(screen.getByTitle("Duplicate kit"));

      expect(screen.getByTestId("duplicate-dest-input")).toHaveFocus();
    });

    it("calls onDuplicate (legacy) when onDuplicateKit not provided", () => {
      const mockOnDuplicate = vi.fn();
      render(<KitGridItem {...defaultProps} onDuplicate={mockOnDuplicate} />);
      fireEvent.click(screen.getByTitle("Duplicate kit"));

      expect(mockOnDuplicate).toHaveBeenCalledTimes(1);
      expect(
        screen.queryByTestId("duplicate-dest-input"),
      ).not.toBeInTheDocument();
    });

    it("updates destination input value", () => {
      render(<KitGridItem {...duplicateProps} />);
      fireEvent.click(screen.getByTitle("Duplicate kit"));

      const input = screen.getByTestId("duplicate-dest-input");
      fireEvent.change(input, { target: { value: "b5" } });
      expect(input).toHaveValue("B5"); // Should uppercase
    });

    it("calls onDuplicateKit when confirm is clicked", async () => {
      render(<KitGridItem {...duplicateProps} />);
      fireEvent.click(screen.getByTitle("Duplicate kit"));

      const input = screen.getByTestId("duplicate-dest-input");
      fireEvent.change(input, { target: { value: "B5" } });
      fireEvent.click(screen.getByTestId("confirm-duplicate-button"));

      expect(duplicateProps.onDuplicateKit).toHaveBeenCalledWith("A0", "B5");
    });

    it("submits on Enter key in input", async () => {
      render(<KitGridItem {...duplicateProps} />);
      fireEvent.click(screen.getByTitle("Duplicate kit"));

      const input = screen.getByTestId("duplicate-dest-input");
      fireEvent.change(input, { target: { value: "C2" } });
      fireEvent.keyDown(input, { key: "Enter" });

      expect(duplicateProps.onDuplicateKit).toHaveBeenCalledWith("A0", "C2");
    });

    it("closes popover after successful duplication", async () => {
      render(<KitGridItem {...duplicateProps} />);
      fireEvent.click(screen.getByTitle("Duplicate kit"));

      const input = screen.getByTestId("duplicate-dest-input");
      fireEvent.change(input, { target: { value: "B5" } });
      fireEvent.click(screen.getByTestId("confirm-duplicate-button"));

      await vi.waitFor(() => {
        expect(
          screen.queryByTestId("duplicate-dest-input"),
        ).not.toBeInTheDocument();
      });
    });

    it("shows error when duplication fails", async () => {
      const props = {
        ...duplicateProps,
        onDuplicateKit: vi
          .fn<NonNullable<ItemProps["onDuplicateKit"]>>()
          .mockResolvedValue({ error: "Slot already occupied" }),
      };
      render(<KitGridItem {...props} />);
      fireEvent.click(screen.getByTitle("Duplicate kit"));

      const input = screen.getByTestId("duplicate-dest-input");
      fireEvent.change(input, { target: { value: "B5" } });
      fireEvent.click(screen.getByTestId("confirm-duplicate-button"));

      await screen.findByText("Slot already occupied");
      // Popover should remain open on error
      expect(screen.getByTestId("duplicate-dest-input")).toBeInTheDocument();
    });

    it("closes popover when cancel is clicked", () => {
      render(<KitGridItem {...duplicateProps} />);
      fireEvent.click(screen.getByTitle("Duplicate kit"));

      expect(screen.getByTestId("duplicate-dest-input")).toBeInTheDocument();
      fireEvent.click(screen.getByText("Cancel"));

      expect(
        screen.queryByTestId("duplicate-dest-input"),
      ).not.toBeInTheDocument();
    });

    it("resets state when reopening duplicate popover", () => {
      render(<KitGridItem {...duplicateProps} />);

      // Open, type something, close
      fireEvent.click(screen.getByTitle("Duplicate kit"));
      fireEvent.change(screen.getByTestId("duplicate-dest-input"), {
        target: { value: "X9" },
      });
      fireEvent.click(screen.getByText("Cancel"));

      // Reopen - should be empty
      fireEvent.click(screen.getByTitle("Duplicate kit"));
      const input = screen.getByTestId("duplicate-dest-input");
      expect(input).toHaveValue("");
    });
  });

  describe("[Q-06] keys and clicks inside the card (#889)", () => {
    const keyProps = {
      ...defaultProps,
      kitData: { ...defaultProps.kitData, editable: true, locked: false },
      onDeleteKit: vi
        .fn<NonNullable<ItemProps["onDeleteKit"]>>()
        .mockResolvedValue(undefined),
      onDuplicateKit: vi
        .fn<NonNullable<ItemProps["onDuplicateKit"]>>()
        .mockResolvedValue({}),
      onRequestDeleteSummary: vi
        .fn<NonNullable<ItemProps["onRequestDeleteSummary"]>>()
        .mockResolvedValue({ locked: false, sampleCount: 3 }),
    };

    it.each(["{Enter}", " "])(
      "[UC-10] %j on the bookmark button bookmarks and does not open the kit",
      async (key) => {
        const onSelect = vi.fn();
        const onToggleFavorite = vi.fn();
        render(
          <KitGridItem
            {...keyProps}
            onSelect={onSelect}
            onToggleFavorite={onToggleFavorite}
          />,
        );
        screen.getByTitle("Add to favorites").focus();
        await userEvent.keyboard(key);

        expect(onToggleFavorite).toHaveBeenCalledWith("A0");
        expect(onSelect).not.toHaveBeenCalled();
      },
    );

    it.each(["{Enter}", " "])(
      "[UC-15] %j on the duplicate button opens its popover and does not open the kit",
      async (key) => {
        const onSelect = vi.fn();
        render(<KitGridItem {...keyProps} onSelect={onSelect} />);
        screen.getByTitle("Duplicate kit").focus();
        await userEvent.keyboard(key);

        expect(screen.getByTestId("duplicate-dest-input")).toBeInTheDocument();
        expect(onSelect).not.toHaveBeenCalled();
      },
    );

    it.each(["{Enter}", " "])(
      "[UC-16] %j on the delete button opens its popover and does not open the kit",
      async (key) => {
        const onSelect = vi.fn();
        render(<KitGridItem {...keyProps} onSelect={onSelect} />);
        screen.getByTestId("delete-kit-button").focus();
        await userEvent.keyboard(key);

        expect(
          await screen.findByTestId("confirm-delete-button"),
        ).toBeInTheDocument();
        expect(onSelect).not.toHaveBeenCalled();
      },
    );

    it("[UC-15] Enter in the duplicate field duplicates and does not open the kit", async () => {
      const onSelect = vi.fn();
      render(<KitGridItem {...keyProps} onSelect={onSelect} />);
      await userEvent.click(screen.getByTitle("Duplicate kit"));
      await userEvent.keyboard("c2{Enter}");

      expect(keyProps.onDuplicateKit).toHaveBeenCalledWith("A0", "C2");
      expect(onSelect).not.toHaveBeenCalled();
    });

    it("[UC-15] typing a space in the duplicate field does not open the kit", async () => {
      const onSelect = vi.fn();
      render(<KitGridItem {...keyProps} onSelect={onSelect} />);
      await userEvent.click(screen.getByTitle("Duplicate kit"));
      await userEvent.keyboard("c 2");

      expect(onSelect).not.toHaveBeenCalled();
    });

    it("[UC-15] Escape in the duplicate field closes the popover only", async () => {
      const onSelect = vi.fn();
      render(<KitGridItem {...keyProps} onSelect={onSelect} />);
      await userEvent.click(screen.getByTitle("Duplicate kit"));
      await userEvent.keyboard("{Escape}");

      expect(
        screen.queryByTestId("duplicate-dest-input"),
      ).not.toBeInTheDocument();
      expect(onSelect).not.toHaveBeenCalled();
    });

    it("[UC-15] a click on the popover's padding or label does not open the kit", async () => {
      const onSelect = vi.fn();
      render(<KitGridItem {...keyProps} onSelect={onSelect} />);
      await userEvent.click(screen.getByTitle("Duplicate kit"));
      await userEvent.click(screen.getByTestId("action-popover"));
      await userEvent.click(screen.getByText("Duplicate A0 to:"));

      expect(onSelect).not.toHaveBeenCalled();
    });

    it.each(["{Enter}", " "])(
      "%j on the card itself still opens the kit",
      async (key) => {
        const onSelect = vi.fn();
        render(<KitGridItem {...keyProps} isSelected onSelect={onSelect} />);
        screen.getByTestId("kit-item-A0").focus();
        await userEvent.keyboard(key);

        expect(onSelect).toHaveBeenCalledTimes(1);
      },
    );

    it("a click on the card or its kit name still opens the kit", async () => {
      const onSelect = vi.fn();
      render(<KitGridItem {...keyProps} onSelect={onSelect} />);
      await userEvent.click(screen.getByTestId("kit-item-A0"));
      onSelect.mockClear();
      await userEvent.click(screen.getByText("A0"));

      expect(onSelect).toHaveBeenCalledTimes(1);
    });
  });

  describe("Voice names on empty kits", () => {
    it("should show voice names when kit has no samples", () => {
      mockExtractVoiceNames.mockReturnValue({ 1: "kick", 2: "snare" });
      render(
        <KitGridItem
          {...defaultProps}
          kitData={{
            ...defaultProps.kitData,
            voices: [
              createMockVoice({
                id: 1,
                kit_name: "A0",
                stereo_mode: false,
                voice_alias: "kick",
                voice_number: 1,
              }),
              createMockVoice({
                id: 2,
                kit_name: "A0",
                stereo_mode: false,
                voice_alias: "snare",
                voice_number: 2,
              }),
            ],
          }}
          sampleCounts={undefined}
        />,
      );

      expect(screen.getByText("Kick")).toBeInTheDocument();
      expect(screen.getByText("Snare")).toBeInTheDocument();
    });
  });

  // #537: the kit list carries whether main found the kit quarantined
  describe("[UC-08] quarantine indicator", () => {
    it("shows an icon with a label for a quarantined kit", () => {
      render(
        <KitGridItem
          {...defaultProps}
          kitData={{ ...defaultProps.kitData, quarantined: true }}
        />,
      );
      const indicator = screen.getByTestId("quarantine-indicator");
      expect(indicator).toHaveAccessibleName(
        "Quarantined: this kit won't be written to the card until it's fixed",
      );
      expect(indicator).toHaveAttribute(
        "title",
        "Quarantined: this kit won't be written to the card until it's fixed",
      );
    });

    it("shows nothing for a kit that isn't", () => {
      render(<KitGridItem {...defaultProps} />);
      expect(screen.queryByTestId("quarantine-indicator")).toBeNull();
    });
  });

  // #814: the cell's aria-label replaces its children's names, so the icon's
  // own label never reaches a screen reader; the cell describes itself with it
  describe("[Q-06][UC-08] quarantine announcement (#814)", () => {
    const QUARANTINED =
      "Quarantined: this kit won't be written to the card until it's fixed";

    it("describes a quarantined kit's cell with the quarantine label", () => {
      render(
        <KitGridItem
          {...defaultProps}
          kitData={{ ...defaultProps.kitData, quarantined: true }}
        />,
      );
      expect(screen.getByRole("gridcell")).toHaveAccessibleDescription(
        QUARANTINED,
      );
    });

    it("keeps the cell's name the same for a quarantined kit", () => {
      render(
        <KitGridItem
          {...defaultProps}
          kitData={{ ...defaultProps.kitData, quarantined: true }}
        />,
      );
      expect(screen.getByRole("gridcell")).toHaveAccessibleName(
        /^Kit .+ - \d+ samples$/,
      );
    });

    it("gives a kit that isn't quarantined no description", () => {
      render(<KitGridItem {...defaultProps} />);
      const cell = screen.getByRole("gridcell");
      expect(cell).not.toHaveAttribute("aria-describedby");
      expect(cell).toHaveAccessibleDescription("");
    });
  });

  // #824: the store check's badge, from main's background check
  describe("[UC-05] [Q-06] store check badge (#824)", () => {
    const MISSING = "2 sample files not found";

    beforeEach(() => {
      storeCheckStore.reset();
    });

    const find = (overrides: Parameters<typeof createStoreCheckFinding>[0]) => {
      act(() => storeCheckStore.apply([createStoreCheckFinding(overrides)]));
    };

    it("shows nothing for a kit the check found nothing in", () => {
      render(<KitGridItem {...defaultProps} />);
      expect(screen.queryByTestId("store-check-badge")).toBeNull();
    });

    it("shows an image with the count as its name and its tooltip", () => {
      render(<KitGridItem {...defaultProps} />);

      find({ kitName: "A0", missing: 2 });

      const badge = screen.getByRole("img", { name: MISSING });
      expect(badge).toHaveAttribute("data-testid", "store-check-badge");
      expect(badge).toHaveAttribute("title", MISSING);
    });

    it("says what is in the kit's folder and not in the kit", () => {
      render(<KitGridItem {...defaultProps} />);

      find({ kitName: "A0", untracked: ["4 a.wav", "4 b.wav", "4 c.wav"] });

      expect(screen.getByTestId("store-check-badge")).toHaveAccessibleName(
        "3 files in this kit's folder aren't in the kit. Scan the kit to add them.",
      );
    });

    it("is one icon for a kit with both", () => {
      render(<KitGridItem {...defaultProps} />);

      find({ kitName: "A0", missing: 2, untracked: ["4 a.wav"] });

      expect(screen.getAllByTestId("store-check-badge")).toHaveLength(1);
      expect(screen.getByTestId("store-check-badge")).toHaveAccessibleName(
        "2 sample files not found; 1 file in the folder isn't in the kit",
      );
    });

    it("is part of the card's accessible name, which replaces its children's names", () => {
      render(<KitGridItem {...defaultProps} />);

      find({ kitName: "A0", missing: 2 });

      expect(screen.getByRole("gridcell")).toHaveAccessibleName(
        `Kit A0 - 10 samples - ${MISSING}`,
      );
    });

    it("shows beside the quarantine icon when both apply", () => {
      render(
        <KitGridItem
          {...defaultProps}
          kitData={{ ...defaultProps.kitData, quarantined: true }}
        />,
      );

      find({ kitName: "A0", missing: 2, quarantined: true, unreadable: 1 });

      expect(screen.getByTestId("quarantine-indicator")).toBeInTheDocument();
      expect(screen.getByTestId("store-check-badge")).toBeInTheDocument();
    });

    it("isn't shown for a file that can't be read: the quarantine icon is", () => {
      render(
        <KitGridItem
          {...defaultProps}
          kitData={{ ...defaultProps.kitData, quarantined: true }}
        />,
      );

      find({ kitName: "A0", quarantined: true, unreadable: 1 });

      expect(screen.getByTestId("quarantine-indicator")).toBeInTheDocument();
      expect(screen.queryByTestId("store-check-badge")).toBeNull();
    });

    it("goes when the files are back", () => {
      render(<KitGridItem {...defaultProps} />);
      find({ kitName: "A0", missing: 2 });

      find({ kitName: "A0" });

      expect(screen.queryByTestId("store-check-badge")).toBeNull();
      expect(screen.getByRole("gridcell")).toHaveAccessibleName(
        "Kit A0 - 10 samples",
      );
    });

    it("is for this kit only", () => {
      render(<KitGridItem {...defaultProps} />);

      find({ kitName: "B1", missing: 2 });

      expect(screen.queryByTestId("store-check-badge")).toBeNull();
    });
  });

  describe("[Q-07] favorite pulse timer (#709)", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const pulseIcon = () =>
      screen.getByTitle("Add to favorites").querySelector("svg");

    it("pulses for 200 ms after adding a favorite", () => {
      render(<KitGridItem {...defaultProps} onToggleFavorite={vi.fn()} />);

      fireEvent.click(screen.getByTitle("Add to favorites"));
      expect(pulseIcon()).toHaveClass("animate-favorite-pulse");

      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(pulseIcon()).not.toHaveClass("animate-favorite-pulse");
    });

    it("leaves no pulse timer running after it unmounts", () => {
      const { unmount } = render(
        <KitGridItem {...defaultProps} onToggleFavorite={vi.fn()} />,
      );
      fireEvent.click(screen.getByTitle("Add to favorites"));
      expect(vi.getTimerCount()).toBe(1);

      unmount();

      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
