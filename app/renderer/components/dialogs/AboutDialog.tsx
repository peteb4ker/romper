import { XIcon } from "@phosphor-icons/react";
import React from "react";

import ModalDialog from "../shared/ModalDialog";
import AboutLights from "./AboutLights";

const openExternal = (url: string) => {
  if (globalThis.electronAPI?.openExternal)
    void globalThis.electronAPI.openExternal(url);
  else window.open(url, "_blank", "noopener,noreferrer");
};

interface AboutDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

const AboutDialog: React.FC<AboutDialogProps> = ({ isOpen, onClose }) => {
  const version =
    (import.meta.env ? import.meta.env.VITE_APP_VERSION : undefined) ?? "dev";
  const currentYear = new Date().getFullYear();

  if (!isOpen) return null;

  return (
    <ModalDialog
      aria-labelledby="about-title"
      className="relative rounded-lg shadow-[0_8px_40px_rgba(0,0,0,0.6)] border border-white/10 w-full max-w-lg max-h-[calc(100vh-1rem)] overflow-y-auto bg-black"
      closeOnBackdropClick
      data-testid="about-dialog"
      onClose={onClose}
    >
      {/* The lights scroll with the text over them */}
      <div className="relative">
        <AboutLights />

        {/* Close button */}
        <button
          aria-label="Close dialog"
          className="absolute top-3 right-3 z-10 text-white/60 hover:text-white transition-colors"
          onClick={onClose}
          type="button"
        >
          <XIcon size={20} />
        </button>

        {/* The lights spell the name in the space above the text */}
        <div className="relative px-8 pt-[164px] pb-8 text-center pointer-events-none">
          <h2 className="sr-only" id="about-title">
            About Romper
          </h2>

          {/* Subtitle */}
          <p className="text-sm text-white/70">Rample SD Card Manager</p>

          {/* Info section */}
          <div className="mt-4 space-y-2 text-xs text-white/60">
            <p>&copy; Pete Baker {currentYear}</p>
            <p>
              This application is{" "}
              <span className="font-semibold text-white/70">
                not affiliated with Squarp SAS
              </span>
            </p>
            <p>
              Licensed under the{" "}
              <button
                className="underline text-white/80 hover:text-white transition-colors pointer-events-auto"
                onClick={() =>
                  openExternal("https://opensource.org/licenses/MIT")
                }
                type="button"
              >
                MIT license
              </button>
            </p>
          </div>

          {/* GitHub button */}
          <div className="mt-4">
            <button
              className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white font-medium text-sm rounded-md border border-white/20 shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-white/40"
              onClick={() =>
                openExternal("https://github.com/peteb4ker/romper/")
              }
              type="button"
            >
              <svg
                aria-hidden="true"
                className="inline-block"
                fill="currentColor"
                height="16"
                width="16"
              >
                <path d="M8 .3a8 8 0 0 0-2.53 15.59c.4.07.54-.17.54-.38v-1.36c-2.22.48-2.69-1.07-2.69-1.07-.36-.92-.88-1.17-.88-1.17-.72-.49.05-.48.05-.48.8.06 1.22.82 1.22.82.71 1.22 1.87.86 2.33.66.07-.52.28-.86.5-1.06-1.78-.2-3.65-.89-3.65-3.96 0-.87.31-1.58.82-2.14-.08-.2-.36-1.02.08-2.12 0 0 .67-.22 2.2.82A7.65 7.65 0 0 1 8 4.64c.68.003 1.36.09 2 .28 1.52-1.03 2.19-.82 2.19-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.14 0 3.08-1.87 3.76-3.65 3.96.29.25.54.73.54 1.48v2.19c0 .21.14.46.55.38A8 8 0 0 0 8 .3" />
              </svg>
              GitHub Repository
            </button>
          </div>

          {/* Footer */}
          <div className="mt-5 text-[10px] text-white/55 space-y-1">
            <p>
              Romper is an <span className="font-semibold">open-source</span>{" "}
              Electron app for managing Squarp Rample SD cards.
            </p>
            <p>
              <button
                className="underline text-white/70 hover:text-white/80 transition-colors pointer-events-auto"
                onClick={() =>
                  openExternal("https://github.com/peteb4ker/romper/issues")
                }
                type="button"
              >
                Feedback, bug reports
              </button>{" "}
              , and contributions are welcome.
            </p>
            <p className="font-mono">
              Version: <span className="font-medium">{version}</span>
            </p>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
};

export default AboutDialog;
