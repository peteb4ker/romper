import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { STEPS_NOT_SAVED, useStepPattern } from "../useStepPattern";

/** The pattern of a kit without one */
const DEFAULT = vi.hoisted(() => [
  [1, 0, 1, 0],
  [0, 1, 0, 1],
]);

vi.mock("../stepPatternConstants", () => ({
  ensureValidStepPattern: vi.fn((pattern) => pattern ?? DEFAULT),
}));

type Props = Parameters<typeof useStepPattern>[0];

/** The kit's saved steps, and `n` steps more */
const SAVED = [
  [1, 0, 0, 0],
  [0, 0, 0, 0],
];
const edit = (n: number) => [
  [1, ...Array.from({ length: 3 }, (_, i) => (i < n ? 1 : 0))],
  [0, 0, 0, 0],
];

const REFUSED = { error: "disk full", success: false };

describe("useStepPattern", () => {
  const updateStepPattern = () =>
    vi.mocked(globalThis.electronAPI.updateStepPattern);

  /** The hook for kit A0, whose steps are SAVED */
  function render(props: Partial<Props> = {}) {
    const onMessage = vi.fn();
    const onSaved = vi.fn();
    const initialProps: Props = {
      initialPattern: SAVED,
      kitName: "A0",
      onMessage,
      onSaved,
      ...props,
    };
    const { rerender, result } = renderHook(useStepPattern, { initialProps });
    return {
      onMessage,
      onSaved,
      result,
      save: (pattern: number[][]) =>
        act(() => result.current.setStepPattern(pattern)),
      update: (changed: Partial<Props>) =>
        rerender({ ...initialProps, ...changed }),
    };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the kit's steps, and the kit's new ones when they change", () => {
    const { result, update } = render();
    expect(result.current.stepPattern).toEqual(SAVED);

    update({ initialPattern: edit(2) });
    expect(result.current.stepPattern).toEqual(edit(2));
  });

  it("shows the default pattern for a kit without one", () => {
    const { result } = render({ initialPattern: undefined });
    expect(result.current.stepPattern).toEqual(DEFAULT);
  });

  it("keeps the same setter from one render to the next", () => {
    const { result, update } = render();
    const { setStepPattern } = result.current;
    update({});
    expect(result.current.setStepPattern).toBe(setStepPattern);
  });

  describe("[UC-30] saving steps", () => {
    it("shows them, and passes on the kit main returned with the save (#452)", async () => {
      const edited = { name: "A0", step_pattern: edit(1) };
      updateStepPattern().mockResolvedValue({
        data: edited as never,
        success: true,
      });
      const { onMessage, onSaved, result, save } = render();

      await save(edit(1));

      expect(updateStepPattern()).toHaveBeenCalledWith("A0", edit(1), "A");
      expect(result.current.stepPattern).toEqual(edit(1));
      expect(onSaved).toHaveBeenCalledExactlyOnceWith(edited);
      expect(onMessage).not.toHaveBeenCalled();
    });

    it("saves to the kit that's open now", async () => {
      const { save, update } = render();
      update({ kitName: "B0" });

      await save(edit(1));

      expect(updateStepPattern()).toHaveBeenCalledExactlyOnceWith(
        "B0",
        edit(1),
        "A",
      );
    });

    it("changes nothing without a kit", async () => {
      const { result, save } = render({ kitName: "" });

      await save(edit(1));

      expect(updateStepPattern()).not.toHaveBeenCalled();
      expect(result.current.stepPattern).toEqual(SAVED);
    });

    it.each([
      ["the bridge to main", undefined],
      ["a way to save steps", {}],
    ])("changes nothing without %s", async (_label, electronAPI) => {
      vi.stubGlobal("electronAPI", electronAPI);
      const { result, save } = render();

      await save(edit(1));

      expect(result.current.stepPattern).toEqual(SAVED);
    });
  });

  describe("[UC-30] [UC-36] a step edit that isn't saved says so (#511)", () => {
    it.each([
      ["main refuses", async () => REFUSED],
      [
        "the save throws",
        async () => {
          throw new Error("IPC gone");
        },
      ],
    ])(
      "puts the saved steps back and tells the user once when %s",
      async (_how, answer) => {
        updateStepPattern().mockImplementation(answer);
        const { onMessage, onSaved, result, save } = render();

        await save(edit(1));

        expect(result.current.stepPattern).toEqual(SAVED);
        expect(onMessage).toHaveBeenCalledExactlyOnceWith(
          "Couldn't save the steps, so they're back as they were. Try again.",
          "error",
        );
        expect(onSaved).not.toHaveBeenCalled();
      },
    );

    it("puts the default pattern back in a kit without one", async () => {
      updateStepPattern().mockResolvedValue(REFUSED);
      const { result, save } = render({ initialPattern: undefined });

      await save(edit(1));

      expect(result.current.stepPattern).toEqual(DEFAULT);
    });

    it("gives one message for several quick edits that all fail", async () => {
      updateStepPattern().mockResolvedValue(REFUSED);
      const { onMessage, result } = render();

      await act(async () => {
        await Promise.all(
          [1, 2, 3].map((n) => result.current.setStepPattern(edit(n))),
        );
      });

      expect(onMessage).toHaveBeenCalledTimes(1);
      expect(result.current.stepPattern).toEqual(SAVED);
    });

    it("goes back to the last saved steps, not the ones the kit loaded with", async () => {
      const { result, save } = render();
      await save(edit(1));

      updateStepPattern().mockResolvedValue(REFUSED);
      await save(edit(3));

      expect(result.current.stepPattern).toEqual(edit(1));
    });

    it("goes back to the steps the kit was reloaded with", async () => {
      updateStepPattern().mockResolvedValue(REFUSED);
      const { result, save, update } = render();
      update({ initialPattern: edit(2) });

      await save(edit(3));

      expect(result.current.stepPattern).toEqual(edit(2));
    });
  });

  // A kit that comes back while a step edit is saving (another save's, or
  // an older read) doesn't take that edit off screen (#778)
  describe("[UC-30] [Q-01] a step still saving stays on screen (#778)", () => {
    type Answer = { data?: never; error?: string; success: boolean };
    const off = [[0, 0, 0, 0]];
    const withA = [[127, 0, 0, 0]];
    const withAB = [[127, 127, 0, 0]];

    // Each save waits until the test answers it
    function deferSaves() {
      const answers: ((answer: Answer) => void)[] = [];
      vi.mocked(globalThis.electronAPI.updateStepPattern).mockImplementation(
        () =>
          new Promise((resolve) => {
            answers.push(resolve);
          }),
      );
      return answers;
    }

    function renderSteps(onMessage = vi.fn()) {
      return renderHook(
        ({ initialPattern, kitName }) =>
          useStepPattern({ initialPattern, kitName, onMessage }),
        { initialProps: { initialPattern: off, kitName: "A0" } },
      );
    }

    it("keeps the second toggle on when the first save's kit comes back first", async () => {
      const answers = deferSaves();
      const { rerender, result } = renderSteps();

      let first: Promise<boolean> | undefined;
      let second: Promise<boolean> | undefined;
      act(() => {
        first = result.current.setStepPattern(withA);
      });
      act(() => {
        second = result.current.setStepPattern(withAB);
      });
      await act(async () => {
        answers[0]({ data: { step_pattern: withA } as never, success: true });
        await first;
      });
      // The kit as the first save left it: A, not B
      rerender({ initialPattern: [[127, 0, 0, 0]], kitName: "A0" });
      expect(result.current.stepPattern).toEqual(withAB);

      await act(async () => {
        answers[1]({ success: true });
        await second;
      });
      rerender({ initialPattern: [[127, 127, 0, 0]], kitName: "A0" });
      expect(result.current.stepPattern).toEqual(withAB);
    });

    it("keeps both toggles when the saves answer out of order", async () => {
      const answers = deferSaves();
      const { rerender, result } = renderSteps();

      let first: Promise<boolean> | undefined;
      let second: Promise<boolean> | undefined;
      act(() => {
        first = result.current.setStepPattern(withA);
        second = result.current.setStepPattern(withAB);
      });
      await act(async () => {
        answers[1]({ success: true });
        await second;
      });
      rerender({ initialPattern: [[127, 127, 0, 0]], kitName: "A0" });
      expect(result.current.stepPattern).toEqual(withAB);

      // A read sent before B lands while A is still saving
      rerender({ initialPattern: [[0, 0, 0, 0]], kitName: "A0" });
      expect(result.current.stepPattern).toEqual(withAB);

      await act(async () => {
        answers[0]({ success: true });
        await first;
      });
      expect(result.current.stepPattern).toEqual(withAB);
    });

    it("puts back only the toggle whose save failed", async () => {
      const answers = deferSaves();
      const onMessage = vi.fn();
      const { rerender, result } = renderSteps(onMessage);

      let first: Promise<boolean> | undefined;
      let second: Promise<boolean> | undefined;
      act(() => {
        first = result.current.setStepPattern(withA);
      });
      act(() => {
        second = result.current.setStepPattern(withAB);
      });
      await act(async () => {
        answers[0]({ success: true });
        await first;
      });
      // A reload sent before either toggle lands while B is saving
      rerender({ initialPattern: [[0, 0, 0, 0]], kitName: "A0" });
      expect(result.current.stepPattern).toEqual(withAB);
      await act(async () => {
        answers[1]({ error: "disk full", success: false });
        await second;
      });

      expect(result.current.stepPattern).toEqual(withA);
      expect(onMessage).toHaveBeenCalledTimes(1);
      expect(onMessage).toHaveBeenCalledWith(STEPS_NOT_SAVED, "error");
    });

    it("keeps a toggle still saving over an older reload, then shows the kit", async () => {
      const answers = deferSaves();
      const { rerender, result } = renderSteps();

      let saving: Promise<boolean> | undefined;
      act(() => {
        saving = result.current.setStepPattern(withA);
      });
      // A reload sent before the toggle, with something else changed
      rerender({ initialPattern: [[0, 0, 0, 127]], kitName: "A0" });
      expect(result.current.stepPattern).toEqual(withA);

      await act(async () => {
        answers[0]({ success: true });
        await saving;
      });
      // The kit the save returned
      rerender({ initialPattern: [[127, 0, 0, 127]], kitName: "A0" });
      expect(result.current.stepPattern).toEqual([[127, 0, 0, 127]]);
    });

    it("shows another kit's steps while this kit's toggle saves", async () => {
      const answers = deferSaves();
      const { rerender, result } = renderSteps();

      let saving: Promise<boolean> | undefined;
      act(() => {
        saving = result.current.setStepPattern(withA);
      });
      rerender({ initialPattern: [[0, 0, 127, 0]], kitName: "A1" });
      expect(result.current.stepPattern).toEqual([[0, 0, 127, 0]]);

      await act(async () => {
        answers[0]({ success: true });
        await saving;
      });
      expect(result.current.stepPattern).toEqual([[0, 0, 127, 0]]);
    });
  });

  // The sequencer's undo history keeps only saved edits (#570)
  describe("[UC-26] resolves to whether the steps were saved", () => {
    const pattern = [[127, 0, 0, 0]];
    const initialPattern = [[0, 0, 0, 0]];

    it("is true once main saves them, false when it refuses", async () => {
      const { result } = render({ initialPattern });
      vi.mocked(globalThis.electronAPI.updateStepPattern).mockResolvedValueOnce(
        { success: true },
      );
      let saved: boolean | undefined;
      await act(async () => {
        saved = await result.current.setStepPattern(pattern);
      });
      expect(saved).toBe(true);

      vi.mocked(globalThis.electronAPI.updateStepPattern).mockResolvedValueOnce(
        { error: "disk full", success: false },
      );
      await act(async () => {
        saved = await result.current.setStepPattern([[0, 127, 0, 0]]);
      });
      expect(saved).toBe(false);
    });

    it("is false when another kit opened while saving", async () => {
      let answer: (value: { success: boolean }) => void = () => {};
      vi.mocked(globalThis.electronAPI.updateStepPattern).mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const { rerender, result } = renderHook(
        ({ kitName }) => useStepPattern({ initialPattern: null, kitName }),
        { initialProps: { kitName: "A0" } },
      );

      let pending: Promise<boolean> | undefined;
      act(() => {
        pending = result.current.setStepPattern(pattern);
      });
      rerender({ kitName: "A1" });
      let saved: boolean | undefined;
      await act(async () => {
        answer({ success: true });
        saved = await pending;
      });

      expect(saved).toBe(false);
    });
  });
});
