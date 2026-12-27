import type {
  DbResult,
  KitEdit,
  KitWithRelations,
} from "@romper/shared/db/schema";
import type { SampleEditChange } from "@romper/shared/sampleEdit";
import type { AnyUndoAction } from "@romper/shared/undoTypes";

import React from "react";

import type { SequenceUndo, VoiceSamples } from "./kitTypes";

import KitEditor from "./KitEditor";

interface KitEditorContainerProps {
  kit: KitWithRelations;
  kitError?: null | string;
  kitIndex: number;
  kitName: string;
  kits: KitWithRelations[];
  onAddUndoAction: (action: AnyUndoAction) => void;
  onBack: (scrollToKit?: string) => Promise<void>;
  onBpmSaved?: (kitName: string, bpm: number) => void;
  onEditsSaved?: (kitName: string, changes: SampleEditChange[]) => void;
  onGainSaved?: (
    kitName: string,
    voiceNumber: number,
    slotNumber: number,
    gainDb: number,
  ) => void;
  onKitUpdated: (kitName: string, edited?: KitEdit) => Promise<void>;
  onMessage: (text: string, type?: string, duration?: number) => void;
  onNextKit: () => void;
  onPrevKit: () => void;
  onRefreshKitMetadata?: () => Promise<void>;
  onRequestSamplesReload: (
    kitName?: string,
    edited?: KitWithRelations,
  ) => Promise<void>;
  onSwingSaved?: (kitName: string, swing: number) => void;
  onToggleEditableMode?: (kitName: string) => Promise<void>;
  onToggleFavorite?: (
    kitName: string,
  ) => Promise<DbResult<{ isFavorite: boolean }>>;
  onUpdateKitAlias?: (kitName: string, alias: string) => Promise<void>;
  samples: VoiceSamples;
  sequenceUndo?: SequenceUndo;
}

/**
 * Container component for KitEditor
 * Provides memoization and prop optimization
 */
const KitEditorContainer: React.FC<KitEditorContainerProps> = (props) => {
  const {
    kit,
    kitError,
    kitIndex,
    kitName,
    kits,
    onAddUndoAction,
    onBack,
    onBpmSaved,
    onEditsSaved,
    onGainSaved,
    onKitUpdated,
    onMessage,
    onNextKit,
    onPrevKit,
    onRefreshKitMetadata,
    onRequestSamplesReload,
    onSwingSaved,
    onToggleEditableMode,
    onToggleFavorite,
    onUpdateKitAlias,
    samples,
    sequenceUndo,
  } = props;

  // Memoize callbacks to prevent unnecessary re-renders
  const handleBack = React.useCallback(
    (scrollToKit?: string) => {
      return onBack(scrollToKit);
    },
    [onBack],
  );

  const handleMessage = React.useCallback(
    (text: string, type?: string, duration?: number) => {
      onMessage(text, type, duration);
    },
    [onMessage],
  );

  const handleRequestSamplesReload = React.useCallback(
    (forKit?: string, edited?: KitWithRelations) => {
      return onRequestSamplesReload(forKit, edited);
    },
    [onRequestSamplesReload],
  );

  return (
    <KitEditor
      kit={kit}
      kitError={kitError}
      kitIndex={kitIndex}
      kitName={kitName}
      kits={kits}
      onAddUndoAction={onAddUndoAction}
      onBack={handleBack}
      onBpmSaved={onBpmSaved}
      onEditsSaved={onEditsSaved}
      onGainSaved={onGainSaved}
      onKitUpdated={onKitUpdated}
      onMessage={handleMessage}
      onNextKit={onNextKit}
      onPrevKit={onPrevKit}
      onRefreshKitMetadata={onRefreshKitMetadata}
      onRequestSamplesReload={handleRequestSamplesReload}
      onSwingSaved={onSwingSaved}
      onToggleEditableMode={onToggleEditableMode}
      onToggleFavorite={onToggleFavorite}
      onUpdateKitAlias={onUpdateKitAlias}
      samples={samples}
      sequenceUndo={sequenceUndo}
    />
  );
};

export default React.memo(KitEditorContainer);
