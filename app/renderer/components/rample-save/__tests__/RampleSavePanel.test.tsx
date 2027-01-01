import type {
  RampleKitSaveFound,
  RampleKitSaveView,
} from "@romper/shared/rampleKitSaveView";
import type { RampleFirmwareGuess } from "@romper/shared/rampleSave";

import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  formatTakenAt,
  formatTakenOn,
  RAMPLE_KIT_FIELDS,
  RAMPLE_VOICE_FIELDS,
} from "../rampleSaveFields";
import RampleSavePanel from "../RampleSavePanel";
import { RAMPLE_SAVE_FIELD_LABELS, RAMPLE_SAVE_TEXT } from "../rampleSaveText";

const TAKEN_AT = "2026-10-09T04:12:58.000Z";
const COPY = { folderName: "2026-10-09T04-12-58Z", takenAt: TAKEN_AT };

const firmware: RampleFirmwareGuess = {
  atLeast: "2.00",
  before: "3.00",
  candidates: ["2.00"],
  evidence: [],
  inferred: true,
  label: "2.00 (inferred from settings.rpl's keys)",
};

const four = <T,>(value: T): T[] => [value, value, value, value];

function foundView(
  overrides: Partial<RampleKitSaveFound> = {},
): RampleKitSaveFound {
  return {
    copy: COPY,
    fileName: "L1.rpl",
    firmware,
    kitName: "L1",
    missingKeys: [],
    otherValues: [],
    status: "found",
    values: {
      assignments: four({ param: 9, voice: 0 }),
      bitcrush: four(127),
      env: four(127),
      filter: [189, 127, 127, 127],
      freeze: four(127),
      layerModes: four(1),
      length: four(254),
      level: [42, 127, 127, 127],
      loop: [0, 127, 127, 127],
      muteGroup: [
        [false, true, false, false],
        four(false),
        four(false),
        four(false),
      ],
      pitch: four(127),
      selectedLayer: [1, 0, 3, 2],
      start: four(0),
    },
    ...overrides,
  };
}

/** Open the section, then its raw values */
async function openAllValues() {
  const opened = await openPanel();
  await opened.user.click(
    screen.getByRole("button", { name: RAMPLE_SAVE_TEXT.showAll(false) }),
  );
  return opened;
}

async function openPanel(kitName = "L1") {
  const user = userEvent.setup();
  const view = render(<RampleSavePanel kitName={kitName} />);
  await user.click(await screen.findByTestId("rample-save-toggle"));
  return { user, ...view };
}

function serve(view: RampleKitSaveView) {
  vi.mocked(globalThis.electronAPI.getKitRampleSave).mockResolvedValue({
    data: view,
    success: true,
  });
}

describe("[UC-08] [Q-08] the kit editor's stored settings section (#800)", () => {
  beforeEach(() => {
    vi.mocked(globalThis.electronAPI.getKitRampleSave).mockReset();
    serve(foundView());
  });

  describe("[Q-06] collapsed by default, and opened from the keyboard", () => {
    it("starts collapsed, under a heading, saying how many knobs moved and when it was copied", async () => {
      render(<RampleSavePanel kitName="L1" />);

      const region = await screen.findByRole("region", {
        name: RAMPLE_SAVE_TEXT.title,
      });
      const heading = within(region).getByRole("heading", { level: 2 });
      expect(within(heading).getByRole("button")).toHaveAttribute(
        "aria-expanded",
        "false",
      );
      expect(screen.getByTestId("rample-save-body")).not.toBeVisible();
      // Level and filter on voice 1; its run mode isn't counted
      expect(screen.getByTestId("rample-save-summary")).toHaveTextContent(
        `${RAMPLE_SAVE_TEXT.movedCount(2)} · ${RAMPLE_SAVE_TEXT.copiedOn(formatTakenOn(TAKEN_AT))}`,
      );
    });

    it("opens with Enter, reading again for a newer copy, and closes with Space", async () => {
      const user = userEvent.setup();
      render(<RampleSavePanel kitName="L1" />);
      const toggle = await screen.findByTestId("rample-save-toggle");
      expect(globalThis.electronAPI.getKitRampleSave).toHaveBeenCalledTimes(1);

      await user.tab();
      expect(toggle).toHaveFocus();
      await user.keyboard("{Enter}");

      expect(toggle).toHaveAttribute("aria-expanded", "true");
      expect(toggle).toHaveAttribute(
        "aria-controls",
        screen.getByTestId("rample-save-body").id,
      );
      expect(screen.getByTestId("rample-save-found")).toBeVisible();
      expect(globalThis.electronAPI.getKitRampleSave).toHaveBeenCalledTimes(2);
      expect(globalThis.electronAPI.getKitRampleSave).toHaveBeenLastCalledWith(
        "L1",
      );

      await user.keyboard(" ");
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(screen.getByTestId("rample-save-body")).not.toBeVisible();
    });

    it("goes away for a kit with nothing stored, and is still open for the next one with some", async () => {
      const { rerender } = await openPanel("L1");

      serve({ copy: COPY, firmware, kitName: "L4", status: "noFile" });
      rerender(<RampleSavePanel kitName="L4" />);
      await waitFor(() =>
        expect(
          globalThis.electronAPI.getKitRampleSave,
        ).toHaveBeenLastCalledWith("L4"),
      );
      expect(screen.queryByTestId("rample-save-panel")).toBeNull();

      serve(foundView({ kitName: "L5" }));
      rerender(<RampleSavePanel kitName="L5" />);
      expect(await screen.findByTestId("rample-save-found")).toBeVisible();
    });
  });

  describe("the knobs that moved", () => {
    const voice = (number: number) =>
      screen.getByRole("list", { name: RAMPLE_SAVE_TEXT.voice(number) });

    it("shows only those, each under its voice, and the raw values on request", async () => {
      const { user } = await openPanel();

      expect(
        within(voice(1))
          .getAllByRole("listitem")
          .map((li) => li.textContent),
      ).toEqual(["Level42", "Filter189"]);
      expect(voice(2)).toHaveTextContent(RAMPLE_SAVE_TEXT.noneMoved);
      expect(screen.getByText(RAMPLE_SAVE_TEXT.movedNote)).toBeVisible();
      expect(screen.queryByRole("table")).not.toBeInTheDocument();

      const showAll = screen.getByTestId("rample-save-show-all");
      await user.click(showAll);
      expect(showAll).toHaveTextContent(RAMPLE_SAVE_TEXT.showAll(true));
      expect(showAll).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByTestId("rample-save-all")).toBeVisible();
    });

    it("leaves them and their note out when none moved", async () => {
      const view = foundView();
      view.values.filter = four(127);
      view.values.level = four(127);
      serve(view);
      await openPanel();

      expect(screen.getByTestId("rample-save-summary")).toHaveTextContent(
        RAMPLE_SAVE_TEXT.movedCount(0),
      );
      expect(screen.queryByTestId("rample-save-moved")).toBeNull();
      expect(screen.queryByText(RAMPLE_SAVE_TEXT.movedNote)).toBeNull();
      expect(screen.getByTestId("rample-save-show-all")).toBeVisible();
    });

    it("shows a dash for a voice the file has no knob values for", async () => {
      serve(foundView({ values: { level: [42] } }));
      await openPanel();
      expect(voice(1)).toHaveTextContent("Level42");
      expect(voice(2)).toHaveTextContent(RAMPLE_SAVE_TEXT.missingValueTooltip);
    });

    it("gives no count when the file has no knob values at all", async () => {
      serve(foundView({ values: {} }));
      await openPanel();
      expect(screen.getByTestId("rample-save-summary").textContent).toBe(
        RAMPLE_SAVE_TEXT.copiedOn(formatTakenOn(TAKEN_AT)),
      );
    });
  });

  describe("all values", () => {
    it("shows each voice's raw values, a field to a row", async () => {
      await openAllValues();
      const table = await screen.findByRole("table", {
        name: RAMPLE_SAVE_TEXT.voiceTableCaption,
      });

      const headers = within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent);
      expect(headers).toEqual([1, 2, 3, 4].map(RAMPLE_SAVE_TEXT.voice));

      const row = (key: string) =>
        within(screen.getByTestId(`rample-save-row-${key}`))
          .getAllByRole("cell")
          .map((td) => td.textContent);
      expect(row("level")).toEqual(["42", "127", "127", "127"]);
      expect(row("filter")).toEqual(["189", "127", "127", "127"]);
      expect(row("loop")).toEqual(["0", "127", "127", "127"]);
      expect(row("selected_layer")).toEqual(["1", "0", "3", "2"]);
      expect(row("layer_modes")).toEqual(["1", "1", "1", "1"]);
    });

    it("shows every per-voice field, labeled from the field table, with the device's key", async () => {
      await openAllValues();
      await screen.findByTestId("rample-save-found");

      const rowHeaders = screen
        .getByTestId("rample-save-voices")
        .querySelectorAll("tbody th");
      expect([...rowHeaders].map((th) => th.textContent)).toEqual(
        RAMPLE_VOICE_FIELDS.map(
          (info) =>
            `${info.label}${info.meaning === "inferred" ? ` ${RAMPLE_SAVE_TEXT.inferredSuffix}` : ""}${info.deviceKey}`,
        ),
      );
      // Every label shown is one of the table's
      const labels = new Set(Object.values(RAMPLE_SAVE_FIELD_LABELS));
      for (const info of RAMPLE_VOICE_FIELDS)
        expect(labels).toContain(info.label);
    });

    it("marks every inferred meaning as inferred, with the check that would confirm it", async () => {
      await openAllValues();
      await screen.findByTestId("rample-save-found");

      for (const info of RAMPLE_VOICE_FIELDS) {
        expect(info.meaning).toBe("inferred");
        expect(
          screen.getAllByTitle(RAMPLE_SAVE_TEXT.inferredTooltip(info.check))
            .length,
        ).toBeGreaterThan(0);
      }
      expect(
        screen.getByTitle(
          RAMPLE_SAVE_TEXT.inferredTooltip(RAMPLE_KIT_FIELDS.muteGroup.check),
        ),
      ).toHaveTextContent(RAMPLE_SAVE_TEXT.muteGroupsTitle);
      expect(
        screen.getByTitle(
          RAMPLE_SAVE_TEXT.inferredTooltip(RAMPLE_KIT_FIELDS.assignments.check),
        ),
      ).toHaveTextContent(RAMPLE_SAVE_TEXT.cvAssignmentsTitle);
    });

    it("says when the copy was taken, and the firmware, labeled inferred", async () => {
      await openAllValues();
      const source = await screen.findByTestId("rample-save-source");
      expect(source).toHaveTextContent(
        RAMPLE_SAVE_TEXT.readFrom(formatTakenAt(TAKEN_AT)),
      );
      expect(screen.getByTestId("rample-save-firmware")).toHaveTextContent(
        RAMPLE_SAVE_TEXT.firmware("2.00"),
      );
      expect(screen.getByTestId("rample-save-firmware")).toHaveTextContent(
        /inferred/,
      );
    });

    it("says the firmware is unknown when nothing points to a release", async () => {
      serve(
        foundView({
          firmware: { ...firmware, candidates: [], label: "unknown" },
        }),
      );
      await openAllValues();
      expect(
        await screen.findByTestId("rample-save-firmware"),
      ).toHaveTextContent(RAMPLE_SAVE_TEXT.firmwareUnknown);
    });

    it("shows the mute-group matrix as raw booleans, and the CV assignments as raw numbers", async () => {
      await openAllValues();
      const mutes = await screen.findByTestId("rample-save-mutes");
      const cells = [...mutes.querySelectorAll("tbody td")];
      expect(cells).toHaveLength(16);
      expect(cells[1]).toHaveAttribute(
        "title",
        RAMPLE_SAVE_TEXT.muteCell(1, 2, true),
      );
      expect(cells[1]).toHaveTextContent("true");
      expect(cells[0]).toHaveTextContent("false");

      const cv = screen.getByTestId("rample-save-cv");
      const cvRows = within(cv).getAllByRole("row").slice(1);
      expect(cvRows.map((tr) => tr.textContent)).toEqual(
        [1, 2, 3, 4].map((input) => `${RAMPLE_SAVE_TEXT.cvInput(input)}90`),
      );
    });

    it("shows a dash, not a default, for a value the file hasn't, and lists missing keys", async () => {
      const view = foundView({ missingKeys: ["filter", "mute_group"] });
      delete view.values.filter;
      delete view.values.muteGroup;
      serve(view);
      await openAllValues();

      const filter = await screen.findByTestId("rample-save-row-filter");
      expect(
        within(filter).getAllByTitle(RAMPLE_SAVE_TEXT.missingValueTooltip),
      ).toHaveLength(4);
      expect(screen.queryByTestId("rample-save-mutes")).not.toBeInTheDocument();
      expect(screen.getByTestId("rample-save-missing")).toHaveTextContent(
        RAMPLE_SAVE_TEXT.missingKeys("filter, mute_group"),
      );
    });

    it("lists unknown keys and odd shapes as other values, not hiding them", async () => {
      serve(
        foundView({
          otherValues: [
            { key: "zz_test", unexpectedShape: false, value: 1 },
            {
              key: "assignments[1].extra",
              unexpectedShape: false,
              value: { entries: [["a", [true, null, "x"]]] },
            },
            {
              key: "level",
              unexpectedShape: true,
              value: { opaque: { majorType: 7, size: 3 } },
            },
          ],
        }),
      );
      await openAllValues();

      const other = await screen.findByTestId("rample-save-other");
      expect(
        screen.getByRole("heading", {
          level: 3,
          name: RAMPLE_SAVE_TEXT.otherValuesTitle,
        }),
      ).toBeInTheDocument();
      const terms = within(other).getAllByRole("term");
      const definitions = within(other).getAllByRole("definition");
      expect(terms.map((dt) => dt.textContent)).toEqual([
        "zz_test",
        "assignments[1].extra",
        `level(${RAMPLE_SAVE_TEXT.otherValueUnexpected})`,
      ]);
      expect(definitions.map((dd) => dd.textContent)).toEqual([
        "1",
        '{a: [true, null, "x"]}',
        RAMPLE_SAVE_TEXT.opaqueValue(7, 3),
      ]);
    });

    it("has no other values section when every key is known", async () => {
      await openAllValues();
      await screen.findByTestId("rample-save-found");
      expect(screen.queryByTestId("rample-save-other")).not.toBeInTheDocument();
    });
  });

  describe("without values to show", () => {
    it.each([
      [
        "there's no copy of the card's saved settings yet",
        { kitName: "L1", status: "noCopy" },
      ],
      [
        "the kit has nothing stored",
        { copy: COPY, firmware, kitName: "L1", status: "noFile" },
      ],
    ] as const)("has no section when %s", async (_why, view) => {
      serve(view);
      render(<RampleSavePanel kitName="L1" />);
      await waitFor(() =>
        expect(globalThis.electronAPI.getKitRampleSave).toHaveBeenCalled(),
      );
      await act(async () => {});
      expect(screen.queryByTestId("rample-save-panel")).toBeNull();
    });

    it("says a file Romper can't decode is unreadable, with the reason", async () => {
      serve({
        copy: { folderName: "setup" },
        fileName: "L1.rpl",
        firmware,
        kitName: "L1",
        reason: "Truncated at byte 3",
        status: "unreadable",
      });
      await openPanel();
      expect(screen.getByTestId("rample-save-summary")).toHaveTextContent(
        RAMPLE_SAVE_TEXT.unreadableSummary,
      );
      const body = await screen.findByTestId("rample-save-unreadable");
      expect(body).toHaveTextContent(RAMPLE_SAVE_TEXT.unreadable("L1"));
      expect(body).toHaveTextContent(
        RAMPLE_SAVE_TEXT.unreadableDetail("L1.rpl", "Truncated at byte 3"),
      );
      expect(body).toHaveTextContent(RAMPLE_SAVE_TEXT.readFromUndated);
    });

    it("says when main couldn't read the copy", async () => {
      vi.mocked(globalThis.electronAPI.getKitRampleSave).mockResolvedValue({
        error: "EACCES",
        success: false,
      });
      await openPanel();
      expect(await screen.findByTestId("rample-save-error")).toHaveTextContent(
        RAMPLE_SAVE_TEXT.loadError("EACCES"),
      );
    });
  });
});
