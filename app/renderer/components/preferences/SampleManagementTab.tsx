import { NOTE_NAMES, type NoteName } from "@romper/shared/sampleEdit";
import React from "react";

interface SampleManagementTabProps {
  confirmDestructiveActions: boolean;
  onConfirmDestructiveActionsChange: (checked: boolean) => void;
  onTuningKeyChange: (key: NoteName) => void;
  tuningKey: NoteName;
}

const SampleManagementTab: React.FC<SampleManagementTabProps> = ({
  confirmDestructiveActions,
  onConfirmDestructiveActionsChange,
  onTuningKeyChange,
  tuningKey,
}) => {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-text-primary mb-4">
          Sample Assignment
        </h3>

        <div className="space-y-4">
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <label
                className="text-[13px] font-medium text-text-primary"
                htmlFor="confirm-destructive-checkbox"
              >
                Confirm destructive actions
              </label>
              <p className="text-[13px] text-text-tertiary mt-1">
                Show confirmation prompts before deleting samples
              </p>
            </div>
            <div className="flex items-center ml-4">
              <input
                checked={confirmDestructiveActions}
                className="rounded border-border-default text-accent-primary focus:ring-accent-primary"
                id="confirm-destructive-checkbox"
                onChange={(e) =>
                  onConfirmDestructiveActionsChange(e.target.checked)
                }
                type="checkbox"
              />
            </div>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-text-primary mb-4">Tuning</h3>
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <label
              className="text-[13px] font-medium text-text-primary"
              htmlFor="tuning-key-select"
            >
              Default key
            </label>
            <p className="text-[13px] text-text-tertiary mt-1">
              The key &ldquo;Tune to&rdquo; offers first. Changing it
              doesn&rsquo;t retune samples.
            </p>
          </div>
          <select
            className="ml-4 h-7 px-1.5 text-[13px] rounded-md border border-border-default bg-surface-2 text-text-primary focus:outline-none focus:ring-1 focus:ring-accent-primary"
            id="tuning-key-select"
            onChange={(e) => onTuningKeyChange(e.target.value as NoteName)}
            value={tuningKey}
          >
            {NOTE_NAMES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};

export default SampleManagementTab;
