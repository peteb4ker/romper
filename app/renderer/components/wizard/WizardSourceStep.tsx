import React from "react";

import type { LocalStoreSource } from "../hooks/wizard/useLocalStoreWizardState";

export interface SourceOption {
  /** One line under the label, such as what the chosen card holds */
  detail: string;
  icon: React.ReactNode;
  label: string;
  value: LocalStoreSource;
}

interface WizardSourceStepProps {
  disabled: boolean;
  onSelect: (source: LocalStoreSource) => void;
  options: SourceOption[];
  selected: LocalStoreSource | null;
}

/** What the new library starts with: a card's kits, factory kits or nothing */
const WizardSourceStep: React.FC<WizardSourceStepProps> = ({
  disabled,
  onSelect,
  options,
  selected,
}) => (
  <fieldset disabled={disabled}>
    <legend className="text-[13px] font-medium mb-2">Start with</legend>
    <div className="grid grid-cols-3 gap-3">
      {options.map(({ detail, icon, label, value }) => {
        const isSelected = selected === value;
        return (
          <button
            aria-pressed={isSelected}
            className={`flex flex-col items-start text-left border rounded-lg p-3 transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${
              isSelected
                ? "border-accent-primary ring-1 ring-accent-primary"
                : "border-border-default enabled:hover:border-border-strong"
            }`}
            data-testid={`wizard-source-${value}`}
            key={value}
            onClick={() => onSelect(value)}
            type="button"
          >
            <span aria-hidden="true" className="text-text-secondary">
              {icon}
            </span>
            <span className="mt-2 text-[13px] font-medium text-text-primary">
              {label}
            </span>
            <span
              className="mt-0.5 max-w-full break-words text-xs text-text-tertiary"
              data-testid={`wizard-source-${value}-detail`}
            >
              {detail}
            </span>
          </button>
        );
      })}
    </div>
  </fieldset>
);

export default WizardSourceStep;
