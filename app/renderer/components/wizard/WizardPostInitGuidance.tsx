import React, { useEffect, useRef } from "react";

import type {
  StereoImportNotice,
  TruncationWarning,
} from "../hooks/wizard/useLocalStoreWizardState";

interface WizardPostInitGuidanceProps {
  onDismiss: () => void;
  /** The copy of the card's _save folder failed (#802) */
  rampleSaveNotice?: string;
  /** Setup summary lines for pairs setup linked automatically (#537) */
  stereoNotices: StereoImportNotice[];
  truncationWarnings: TruncationWarning[];
}

/**
 * What setup did that the user should know: one line each, with the kits and
 * files folded under it. The list scrolls, so Show My Kits is always in view
 * however many kits it names.
 */
const WizardPostInitGuidance: React.FC<WizardPostInitGuidanceProps> =
  React.memo(
    ({ onDismiss, rampleSaveNotice, stereoNotices, truncationWarnings }) => {
      // The way on, so Enter takes it
      const doneButton = useRef<HTMLButtonElement>(null);
      useEffect(() => doneButton.current?.focus(), []);

      const fullVoices = truncationWarnings.length;
      const stereoPairs = stereoNotices.length;

      return (
        <div data-testid="wizard-post-init-guidance">
          <div className="max-h-[50vh] overflow-y-auto space-y-3 text-[13px] leading-5 text-text-primary">
            {fullVoices > 0 && (
              <details data-testid="truncation-warnings">
                <summary className="w-fit">
                  {fullVoices === 1
                    ? "1 voice has more than 12 samples. Romper kept its first 12."
                    : `${fullVoices} voices have more than 12 samples. Romper kept the first 12 of each.`}
                </summary>
                <ul className="mt-1.5 pl-4 space-y-1.5 text-text-secondary">
                  {truncationWarnings.map((w) => (
                    <li
                      data-testid="truncation-warning"
                      key={`${w.kitName}-${w.voiceNumber}`}
                    >
                      <span data-testid="truncation-warning-summary">
                        Kit {w.kitName}, voice {w.voiceNumber}: {w.skipped} of{" "}
                        {w.total} samples left out:
                      </span>
                      <ul
                        className="list-disc pl-5 break-all"
                        data-testid="truncation-warning-files"
                      >
                        {w.skippedFiles.map((filename) => (
                          <li key={filename}>{filename}</li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {stereoPairs > 0 && (
              <details data-testid="stereo-summary">
                <summary className="w-fit">
                  {stereoPairs === 1
                    ? "1 stereo pair was linked."
                    : `${stereoPairs} stereo pairs were linked.`}
                </summary>
                <ul className="mt-1.5 pl-4 space-y-0.5 text-text-secondary">
                  {stereoNotices.map((n) => (
                    <li key={`${n.kitName}-${n.voiceNumber}`}>{n.message}</li>
                  ))}
                </ul>
              </details>
            )}

            {rampleSaveNotice && (
              <p data-testid="rample-save-notice">{rampleSaveNotice}</p>
            )}
          </div>

          <div className="flex justify-end mt-5">
            <button
              className="btn-primary h-8 px-3 text-[13px]"
              data-testid="post-init-continue-btn"
              onClick={onDismiss}
              ref={doneButton}
              type="button"
            >
              Show My Kits
            </button>
          </div>
        </div>
      );
    },
  );

WizardPostInitGuidance.displayName = "WizardPostInitGuidance";

export default WizardPostInitGuidance;
