import { MonitorIcon, MoonIcon, SunIcon } from "@phosphor-icons/react";
import React from "react";

import { type ThemeMode } from "../../utils/SettingsContext";

interface AppearanceTabProps {
  onThemeModeChange: (themeMode: ThemeMode) => void;
  themeMode: ThemeMode;
}

const AppearanceTab: React.FC<AppearanceTabProps> = ({
  onThemeModeChange,
  themeMode,
}) => {
  const themeOptions: Array<{
    icon: React.ReactNode;
    label: string;
    value: ThemeMode;
  }> = [
    { icon: <SunIcon size={16} />, label: "Light", value: "light" },
    {
      icon: <MonitorIcon size={16} />,
      label: "System",
      value: "system",
    },
    { icon: <MoonIcon size={16} />, label: "Dark", value: "dark" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <div className="space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-text-primary mb-4">
              Appearance
            </h3>
            <div className="grid grid-cols-3 gap-3">
              {themeOptions.map((option) => {
                const isSelected = themeMode === option.value;

                return (
                  <div
                    className="flex flex-col items-center gap-2"
                    key={option.value}
                  >
                    <button
                      aria-label={`${option.label} theme`}
                      aria-pressed={isSelected}
                      className={`relative w-full h-16 rounded-lg border transition-all duration-200 overflow-hidden ${
                        isSelected
                          ? "border-accent-primary ring-1 ring-accent-primary"
                          : "border-border-default hover:border-border-strong"
                      }`}
                      onClick={() => onThemeModeChange(option.value)}
                    >
                      {option.value === "light" && (
                        <div className="w-full h-full bg-neutral-100 flex items-center justify-center">
                          <SunIcon className="text-neutral-900" size={20} />
                        </div>
                      )}

                      {option.value === "dark" && (
                        <div className="w-full h-full bg-neutral-900 flex items-center justify-center">
                          <MoonIcon className="text-neutral-100" size={20} />
                        </div>
                      )}

                      {option.value === "system" && (
                        <>
                          {/* Split background - light left, dark right */}
                          <div className="absolute inset-0 flex">
                            <div className="w-1/2 bg-neutral-100"></div>
                            <div className="w-1/2 bg-neutral-900"></div>
                          </div>
                          {/* Split monitor icon using two overlapping icons with clipping */}
                          <div className="relative w-full h-full flex items-center justify-center">
                            <div className="relative w-6 h-6">
                              {/* Left half - dark icon on light background */}
                              <div className="absolute inset-0 w-1/2 overflow-hidden">
                                <MonitorIcon
                                  className="text-neutral-900"
                                  size={24}
                                />
                              </div>
                              {/* Right half - light icon on dark background */}
                              <div className="absolute inset-0 w-1/2 left-1/2 overflow-hidden">
                                <MonitorIcon
                                  className="text-neutral-100 -ml-3"
                                  size={24}
                                />
                              </div>
                            </div>
                          </div>
                        </>
                      )}
                    </button>

                    <span
                      className={`text-[13px] font-medium ${
                        isSelected ? "text-text-primary" : "text-text-secondary"
                      }`}
                    >
                      {option.label}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="text-[13px] text-text-tertiary mt-2">
              Choose how Romper looks. System matches your operating system's
              appearance.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AppearanceTab;
