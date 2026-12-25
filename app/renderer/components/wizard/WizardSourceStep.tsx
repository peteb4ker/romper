import React from "react";

import { config } from "../../config";

interface SourceOption {
  icon: React.ReactNode;
  label: string;
  value: string;
}

interface WizardSourceStepProps {
  handleSourceSelect: (value: string) => void;
  setSdCardPath?: (path: string) => void;
  setSourceConfirmed?: (confirmed: boolean) => void;
  sourceConfirmed?: boolean;
  sourceOptions: SourceOption[];
  stateSource: null | string;
}

const WizardSourceStep: React.FC<WizardSourceStepProps> = ({
  handleSourceSelect,
  setSdCardPath,
  setSourceConfirmed,
  sourceConfirmed: _sourceConfirmed,
  sourceOptions,
  stateSource,
}) => {
  // Only show SD card path if source is sdcard
  const isEnvSdCardPath = !!config.sdCardPath;

  // Unified click handler for SD card button
  const handleSdCardClick = async () => {
    if (stateSource !== "sdcard") {
      handleSourceSelect("sdcard");
    }
    if (isEnvSdCardPath) {
      setSourceConfirmed?.(true);
      if (setSdCardPath) setSdCardPath(config.sdCardPath!);
      return;
    }
    if (globalThis.electronAPI?.selectSdCard) {
      const pickedPath = await globalThis.electronAPI.selectSdCard();
      if (pickedPath && setSdCardPath) {
        setSdCardPath(pickedPath);
        setSourceConfirmed?.(true);
      }
    }
  };

  return (
    <div className="mb-4">
      <label
        className="block text-sm font-medium mb-2"
        htmlFor="source-options"
      >
        Choose source
      </label>
      <div className="flex gap-3" id="source-options" role="radiogroup">
        {sourceOptions.map((opt) => {
          const isSdCard = opt.value === "sdcard";
          const isSelected = stateSource === opt.value;
          return (
            <button
              aria-pressed={isSelected}
              className={`flex flex-col items-center border rounded-lg px-4 py-4 flex-1 text-text-secondary transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${
                isSelected
                  ? "border-accent-primary ring-1 ring-accent-primary text-text-primary"
                  : "border-border-default hover:border-border-strong hover:text-text-primary"
              }`}
              data-testid={`wizard-source-${opt.value}`}
              key={opt.value}
              onClick={
                isSdCard
                  ? handleSdCardClick
                  : () => handleSourceSelect(opt.value)
              }
              type="button"
            >
              {opt.icon}
              <span className="mt-2 text-[13px] font-medium text-center">
                {opt.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default WizardSourceStep;
