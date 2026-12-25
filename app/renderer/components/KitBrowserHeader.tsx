import {
  BookmarkSimpleIcon,
  DownloadSimpleIcon,
  GearSixIcon,
  XIcon,
} from "@phosphor-icons/react";
import React, { useEffect } from "react";

import type { BulkScanProgress } from "./hooks/kit-management/useKitScan";

import { isScanFailure } from "./hooks/kit-management/useKitScan";
import { showSearch } from "./led-matrix/ledDisplay";
import LedMatrix from "./led-matrix/LedMatrix";
import SearchInput from "./SearchInput";

interface KitBrowserHeaderProps {
  bulkScanProgress?: BulkScanProgress;
  favoritesCount?: number;
  isSearching?: boolean;
  modifiedCount?: number;
  /** Clears a Scan All result that stays because it failed (#586, #620) */
  onDismissBulkScan?: () => void;
  onSearchChange?: (query: string) => void;
  onSearchClear?: () => void;
  onShowSettings: () => void;
  onSyncToSdCard?: () => void;
  onToggleFavoritesFilter?: () => void;
  onToggleModifiedFilter?: () => void;
  searchQuery?: string;
  showFavoritesOnly?: boolean;
  showModifiedOnly?: boolean;
}

function BulkScanStatus({
  onDismiss,
  progress,
}: Readonly<{ onDismiss?: () => void; progress: BulkScanProgress }>) {
  if (progress.status === "idle") return null;

  if (progress.status === "scanning") {
    const pct = Math.round((progress.current / progress.total) * 100);
    return (
      <div
        className="flex items-center gap-2 px-2.5 py-1 text-xs text-text-secondary"
        data-testid="bulk-scan-progress"
      >
        <div className="w-20 h-1.5 bg-surface-3 rounded-full overflow-hidden">
          <div
            className="h-full bg-accent-primary rounded-full transition-all duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="whitespace-nowrap">
          {progress.current}/{progress.total}: {progress.currentKit}
        </span>
      </div>
    );
  }

  // Some kits failed: a warning, as the kit editor's message is (#540). The
  // whole scan failed: an error.
  let tone = "text-accent-error";
  if (progress.status === "complete") {
    tone =
      progress.failedCount > 0 ? "text-accent-warning" : "text-accent-success";
  }
  // Failures stay until dismissed or the next scan (#586, #620)
  const dismissible = isScanFailure(progress) && onDismiss;
  const message = (
    <span
      className={`px-2 py-1 text-xs ${tone}${dismissible ? " flex-1 min-w-0 break-words" : ""}`}
      data-testid={
        progress.status === "complete"
          ? "bulk-scan-complete"
          : "bulk-scan-error"
      }
    >
      {progress.message}
    </span>
  );
  if (!dismissible) return message;
  return (
    <div className="flex items-start">
      {message}
      <button
        aria-label="Dismiss message"
        className={`flex-shrink-0 px-2 py-1 opacity-60 hover:opacity-100 transition-opacity ${tone}`}
        onClick={onDismiss}
      >
        <XIcon size={14} />
      </button>
    </div>
  );
}

const KitBrowserHeader: React.FC<KitBrowserHeaderProps> = (props) => {
  // The matrix looks out for one word
  const query = props.searchQuery ?? "";
  useEffect(() => {
    showSearch(query);
    return () => showSearch("");
  }, [query]);

  return (
    <div
      className="sticky top-0 z-10 bg-surface-1 px-3 h-12 justify-center flex flex-col border-b border-border-subtle"
      data-testid="kit-browser-header"
    >
      <div className="flex items-center gap-1.5">
        {/* App Icon */}
        <LedMatrix />

        {/* Search — fills available space */}
        {props.onSearchChange && (
          <div className="flex-1 min-w-0 ml-1.5 mr-1">
            <SearchInput
              actions={{
                onChange: props.onSearchChange,
                onClear: props.onSearchClear || (() => {}),
              }}
              state={{
                isSearching: props.isSearching || false,
                value: props.searchQuery || "",
              }}
            />
          </div>
        )}

        {/* Favorites Toggle */}
        {props.onToggleFavoritesFilter && (
          <button
            aria-label={
              props.showFavoritesOnly
                ? "Show all kits"
                : "Show only favorite kits"
            }
            className={`btn-quiet flex-shrink-0 px-2.5 h-8 text-[13px] ${
              props.showFavoritesOnly ? "bg-surface-4 !text-text-primary" : ""
            }`}
            onClick={props.onToggleFavoritesFilter}
            title={
              props.showFavoritesOnly
                ? "Show all kits"
                : "Show only favorite kits"
            }
          >
            <BookmarkSimpleIcon
              className="text-accent-favorite"
              size={14}
              weight="fill"
            />
            Favorites
            {typeof props.favoritesCount === "number" &&
              props.favoritesCount > 0 && (
                <span
                  className={`text-xs tabular-nums font-normal ${
                    props.showFavoritesOnly
                      ? "text-text-secondary"
                      : "text-text-tertiary"
                  }`}
                >
                  {props.favoritesCount}
                </span>
              )}
          </button>
        )}

        {/* Modified Toggle */}
        {props.onToggleModifiedFilter && (
          <button
            aria-label={
              props.showModifiedOnly
                ? "Show all kits"
                : "Show kits with changes not yet on the SD card"
            }
            className={`btn-quiet flex-shrink-0 px-2.5 h-8 text-[13px] ${
              props.showModifiedOnly ? "bg-surface-4 !text-text-primary" : ""
            }`}
            onClick={props.onToggleModifiedFilter}
            title={
              props.showModifiedOnly
                ? "Show all kits"
                : "Show kits with changes not yet on the SD card"
            }
          >
            <span
              aria-hidden
              className="w-1.5 h-1.5 mx-0.5 rounded-full bg-transport-play"
            />
            Modified
            {typeof props.modifiedCount === "number" &&
              props.modifiedCount > 0 && (
                <span
                  className={`text-xs tabular-nums font-normal ${
                    props.showModifiedOnly
                      ? "text-text-secondary"
                      : "text-text-tertiary"
                  }`}
                >
                  {props.modifiedCount}
                </span>
              )}
          </button>
        )}

        <div className="w-1" />

        {/* Write to SD Card */}
        {props.onSyncToSdCard && (
          <button
            className="flex-shrink-0 px-3 h-8 text-[13px] rounded-md bg-text-primary text-text-inverse hover:opacity-85 transition-opacity duration-150 font-medium flex items-center gap-1.5"
            data-testid="sync-to-sd-card"
            onClick={props.onSyncToSdCard}
            title="Write kits to SD card"
          >
            <DownloadSimpleIcon size={14} />
            Write
          </button>
        )}

        {/* Settings */}
        <button
          aria-label="Settings"
          className="btn-quiet flex-shrink-0 w-8 h-8"
          onClick={props.onShowSettings}
          title="Configure settings and preferences"
        >
          <GearSixIcon size={16} />
        </button>
      </div>

      {/* Bulk scan progress bar */}
      {props.bulkScanProgress && props.bulkScanProgress.status !== "idle" && (
        <BulkScanStatus
          onDismiss={props.onDismissBulkScan}
          progress={props.bulkScanProgress}
        />
      )}
    </div>
  );
};

export default KitBrowserHeader;
