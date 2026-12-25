import React, { useState } from "react";

import { libraryFolderIn } from "../hooks/wizard/wizardInitUtils";
import FilePickerButton from "../utils/FilePickerButton";

interface WizardTargetStepProps {
  disabled: boolean;
  selectFolder: () => Promise<string | undefined>;
  setTargetPath: (path: string) => void;
  targetPath: string;
}

/** Where the new library goes: a path to edit, or a folder to pick */
const WizardTargetStep: React.FC<WizardTargetStepProps> = ({
  disabled,
  selectFolder,
  setTargetPath,
  targetPath,
}) => {
  const [isSelecting, setIsSelecting] = useState(false);

  const handleChooseFolder = async () => {
    setIsSelecting(true);
    try {
      const picked = await selectFolder();
      if (picked) setTargetPath(libraryFolderIn(picked));
    } finally {
      setIsSelecting(false);
    }
  };

  return (
    <div className="mt-5">
      <label
        className="block text-[13px] font-medium mb-1.5"
        htmlFor="local-store-path-input"
      >
        Keep my library in
      </label>
      <div className="flex gap-2 items-center">
        <input
          className="flex-1 min-w-0 border border-border-default rounded-md h-8 px-2.5 bg-surface-2 text-[13px] text-text-primary disabled:opacity-60"
          data-testid="wizard-target-path-input"
          disabled={disabled}
          id="local-store-path-input"
          onChange={(e) => setTargetPath(e.target.value)}
          spellCheck={false}
          type="text"
          value={targetPath}
        />
        <FilePickerButton
          className="btn-secondary h-8 px-3 text-[13px]"
          data-testid="wizard-target-browse-btn"
          disabled={disabled}
          isSelecting={isSelecting}
          onClick={handleChooseFolder}
        >
          Change…
        </FilePickerButton>
      </div>
    </div>
  );
};

export default WizardTargetStep;
