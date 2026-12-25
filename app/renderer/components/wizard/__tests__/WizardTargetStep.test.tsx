import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import WizardTargetStep from "../WizardTargetStep";

/** The step with the path state its parent holds */
function Harness({ picked }: { picked?: string }) {
  const [path, setPath] = useState("/home/me/Documents/romper");
  return (
    <WizardTargetStep
      disabled={false}
      selectFolder={async () => picked}
      setTargetPath={setPath}
      targetPath={path}
    />
  );
}

describe("[UC-01] [UC-02] [UC-03] WizardTargetStep", () => {
  it("takes a path typed one key at a time", async () => {
    render(<Harness />);
    const input = screen.getByLabelText("Keep my library in");
    await userEvent.clear(input);
    await userEvent.type(input, "/music/kits");
    expect(input).toHaveValue("/music/kits");
  });

  it("puts the library in a romper folder inside the one picked", async () => {
    render(<Harness picked="/Users/me/Music" />);
    await userEvent.click(screen.getByTestId("wizard-target-browse-btn"));
    await waitFor(() =>
      expect(screen.getByLabelText("Keep my library in")).toHaveValue(
        "/Users/me/Music/romper",
      ),
    );
  });

  it("keeps the path when the picker is cancelled", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByTestId("wizard-target-browse-btn"));
    await waitFor(() =>
      expect(screen.getByTestId("wizard-target-browse-btn")).toBeEnabled(),
    );
    expect(screen.getByLabelText("Keep my library in")).toHaveValue(
      "/home/me/Documents/romper",
    );
  });

  it("can't be changed while setup runs", () => {
    render(
      <WizardTargetStep
        disabled
        selectFolder={vi.fn()}
        setTargetPath={vi.fn()}
        targetPath="/x"
      />,
    );
    expect(screen.getByLabelText("Keep my library in")).toBeDisabled();
    expect(screen.getByTestId("wizard-target-browse-btn")).toBeDisabled();
  });
});
