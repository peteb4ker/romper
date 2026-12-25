import React from "react";

interface WizardStepNavProps {
  currentStep: number;
  stepLabels: string[];
}

const WizardStepNav: React.FC<WizardStepNavProps> = ({
  currentStep,
  stepLabels,
}) => {
  const renderStepContent = (label: string, idx: number) => {
    const isComplete = idx < currentStep;
    const isCurrent = idx === currentStep;

    if (isComplete) {
      return (
        <div className="flex items-center shrink-0">
          <span className="flex items-center justify-center w-6 h-6 rounded-full bg-accent-primary text-xs">
            <svg
              className="w-3.5 h-3.5 text-text-inverse"
              fill="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                clipRule="evenodd"
                d="M19.916 4.626a.75.75 0 0 1 .208 1.04l-9 13.5a.75.75 0 0 1-1.154.114l-6-6a.75.75 0 0 1 1.06-1.06l5.353 5.353 8.493-12.74a.75.75 0 0 1 1.04-.207Z"
                fillRule="evenodd"
              />
            </svg>
          </span>
          <span className="ml-2 text-text-secondary py-1">{label}</span>
        </div>
      );
    }

    if (isCurrent) {
      return (
        <div aria-current="step" className="flex items-center shrink-0">
          <span className="flex items-center justify-center w-6 h-6 rounded-full border border-accent-primary text-xs tabular-nums">
            <span className="text-accent-primary">{idx + 1}</span>
          </span>
          <span className="ml-2 font-medium text-text-primary py-1">
            {label}
          </span>
        </div>
      );
    }

    return (
      <div className="flex items-center shrink-0">
        <span className="flex items-center justify-center w-6 h-6 rounded-full border border-border-default text-xs tabular-nums">
          <span className="text-text-tertiary">{idx + 1}</span>
        </span>
        <span className="ml-2 text-text-tertiary py-1">{label}</span>
      </div>
    );
  };

  return (
    <nav aria-label="Progress" className="mb-6">
      <ol className="flex items-center gap-3 text-[13px]">
        {stepLabels.map((label, idx) => (
          <li
            className="flex items-center gap-3 last:flex-none flex-1"
            key={label}
          >
            {renderStepContent(label, idx)}
            {idx < stepLabels.length - 1 && (
              <div
                aria-hidden="true"
                className="h-px flex-1 min-w-6 bg-border-default"
              />
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
};

export default WizardStepNav;
