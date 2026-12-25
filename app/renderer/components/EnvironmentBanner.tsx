import React from "react";

interface EnvironmentBannerProps {
  localStorePath?: null | string;
  onDismiss: () => void;
}

/**
 * Dismissible banner shown when the local store path is overridden via the
 * ROMPER_LOCAL_PATH environment variable (test mode).
 */
export const EnvironmentBanner: React.FC<EnvironmentBannerProps> = ({
  localStorePath,
  onDismiss,
}) => (
  <div className="bg-surface-3 border-b border-border-subtle px-4 py-1.5">
    <div className="flex items-center justify-between">
      <div className="flex items-center">
        <span className="text-accent-warning text-xs font-medium">
          Test Mode: Using ROMPER_LOCAL_PATH environment override
        </span>
        <span className="ml-2 text-text-tertiary text-xs font-mono">
          {localStorePath}
        </span>
      </div>
      <button className="btn-quiet h-6 px-2 text-xs" onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  </div>
);
