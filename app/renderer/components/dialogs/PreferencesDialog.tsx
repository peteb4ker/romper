import { XIcon } from "@phosphor-icons/react";
import React, { useEffect, useState } from "react";

import { useSettings } from "../../utils/SettingsContext";
import { useChooseExistingLocalStore } from "../hooks/shared/useChooseExistingLocalStore";
import { usePreferenceSaves } from "../hooks/shared/usePreferenceSaves";
import AdvancedTab from "../preferences/AdvancedTab";
import AppearanceTab from "../preferences/AppearanceTab";
import SampleManagementTab from "../preferences/SampleManagementTab";
import ModalDialog from "../shared/ModalDialog";

interface PreferencesDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

const PreferencesDialog: React.FC<PreferencesDialogProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    confirmDestructiveActions,
    localStorePath,
    localStoreStatus,
    setLocalStorePath,
    themeMode,
    tuningKey,
  } = useSettings();
  // A setting that wasn't saved is reported (#570)
  const { saveConfirmDestructiveActions, saveThemeMode, saveTuningKey } =
    usePreferenceSaves();

  const [activeTab, setActiveTab] = useState<
    "advanced" | "appearance" | "samples"
  >("samples");

  // A folder that isn't a store, or a save that fails, is reported on the
  // Advanced tab
  const {
    chooseExistingStore,
    clearError: clearChangeError,
    error: changeError,
    isChoosing,
  } = useChooseExistingLocalStore(setLocalStorePath);

  useEffect(() => {
    if (!isOpen) clearChangeError();
  }, [isOpen, clearChangeError]);

  if (!isOpen) return null;

  return (
    <ModalDialog
      aria-labelledby="preferences-title"
      className="dialog-frame w-full max-w-2xl max-h-[80vh] overflow-hidden"
      closeOnBackdropClick
      data-testid="preferences-dialog"
      onClose={onClose}
    >
      {/* Header */}
      <div className="flex items-center justify-between pl-5 pr-3 h-12 border-b border-border-subtle">
        <h2
          className="text-[15px] font-semibold text-text-primary"
          id="preferences-title"
        >
          Preferences
        </h2>
        <button
          aria-label="Close preferences"
          className="btn-quiet w-7 h-7"
          onClick={onClose}
        >
          <XIcon size={16} />
        </button>
      </div>

      <div className="flex h-96">
        {/* Tabs Sidebar */}
        <div className="w-44 bg-surface-1 border-r border-border-subtle">
          <nav className="p-2">
            <button
              className={`w-full text-left px-2.5 py-1.5 rounded-md mb-0.5 text-[13px] transition-colors ${
                activeTab === "samples"
                  ? "bg-surface-3 text-text-primary font-medium"
                  : "text-text-secondary hover:text-text-primary hover:bg-surface-3/60"
              }`}
              onClick={() => setActiveTab("samples")}
            >
              Sample Management
            </button>
            <button
              className={`w-full text-left px-2.5 py-1.5 rounded-md mb-0.5 text-[13px] transition-colors ${
                activeTab === "appearance"
                  ? "bg-surface-3 text-text-primary font-medium"
                  : "text-text-secondary hover:text-text-primary hover:bg-surface-3/60"
              }`}
              onClick={() => setActiveTab("appearance")}
            >
              Appearance
            </button>
            <button
              className={`w-full text-left px-2.5 py-1.5 rounded-md text-[13px] transition-colors ${
                activeTab === "advanced"
                  ? "bg-surface-3 text-text-primary font-medium"
                  : "text-text-secondary hover:text-text-primary hover:bg-surface-3/60"
              }`}
              onClick={() => setActiveTab("advanced")}
            >
              Advanced
            </button>
          </nav>
        </div>

        {/* Content Area */}
        <div className="flex-1 p-6 overflow-y-auto">
          {activeTab === "samples" && (
            <SampleManagementTab
              confirmDestructiveActions={confirmDestructiveActions}
              onConfirmDestructiveActionsChange={(checked) =>
                void saveConfirmDestructiveActions(checked)
              }
              onTuningKeyChange={(key) => void saveTuningKey(key)}
              tuningKey={tuningKey}
            />
          )}

          {activeTab === "appearance" && (
            <AppearanceTab
              onThemeModeChange={(mode) => void saveThemeMode(mode)}
              themeMode={themeMode}
            />
          )}

          {activeTab === "advanced" && (
            <AdvancedTab
              changeError={changeError}
              isChanging={isChoosing}
              localStorePath={localStorePath}
              localStoreStatus={localStoreStatus}
              onChangeLocalStore={() => void chooseExistingStore()}
            />
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="flex justify-end px-5 py-3 border-t border-border-subtle">
        <button className="btn-primary h-8 px-3 text-[13px]" onClick={onClose}>
          Done
        </button>
      </div>
    </ModalDialog>
  );
};

export default PreferencesDialog;
