import { FolderOpenIcon } from "@phosphor-icons/react";
import { trimTrailing } from "@romper/shared/trimTrailing";
import React, { useState } from "react";

import FilePickerButton from "../utils/FilePickerButton";

interface WizardTargetStepProps {
  defaultPath: string;
  safeSelectLocalStorePath: (() => Promise<string | undefined>) | undefined;
  setTargetPath: (path: string) => void;
  stateTargetPath: string;
}

const WizardTargetStep: React.FC<WizardTargetStepProps> = ({
  defaultPath,
  safeSelectLocalStorePath,
  setTargetPath,
  stateTargetPath,
}) => {
  const [isSelecting, setIsSelecting] = useState(false);

  const handleChooseFolder = async () => {
    if (!safeSelectLocalStorePath) {
      throw new Error("selectLocalStorePath is not available");
    }

    setIsSelecting(true);
    try {
      let path = await safeSelectLocalStorePath();
      if (path) {
        if (!/romper\/?$/.test(path)) {
          // Drop the trailing run of whichever separator the path ends in
          const last = path.at(-1);
          if (last === "/" || last === "\\") path = trimTrailing(path, last);
          path += "/romper";
        }
        setTargetPath(path);
      }
    } finally {
      setIsSelecting(false);
    }
  };

  return (
    <div className="mb-4">
      <label
        className="block text-sm font-medium mb-2"
        htmlFor="local-store-path-input"
      >
        Choose target
      </label>
      <div className="flex gap-2 items-center">
        <input
          aria-label="Local store path"
          className="border border-border-default rounded-md h-8 px-2.5 w-full bg-surface-2 text-[13px] text-text-primary"
          data-testid="wizard-target-path-input"
          id="local-store-path-input"
          onChange={(e) => setTargetPath(e.target.value)}
          placeholder={defaultPath}
          type="text"
          value={stateTargetPath}
        />
        <FilePickerButton
          className="btn-secondary h-8 px-3 text-[13px]"
          data-testid="wizard-target-browse-btn"
          icon={<FolderOpenIcon size={14} />}
          isSelecting={isSelecting}
          onClick={handleChooseFolder}
        >
          Choose…
        </FilePickerButton>
        <button
          aria-label="Use default folder"
          className="btn-quiet h-8 px-3 text-[13px] whitespace-nowrap"
          data-testid="wizard-target-default-btn"
          onClick={() => setTargetPath(defaultPath)}
          type="button"
        >
          Use Default
        </button>
      </div>
    </div>
  );
};

export default WizardTargetStep;
