import { KIT_SWING_MAX, KIT_SWING_MIN } from "@romper/shared/kitSettingLimits";

import { useKitNumber } from "./useKitNumber";

interface UseSwingParams {
  initialSwing?: number;
  kitName: string;
  onMessage?: (text: string, type?: string, duration?: number) => void;
  /** Called once main has saved a kit's swing, to patch the loaded kit */
  onSaved?: (kitName: string, swing: number) => void;
}

export function swingNotSaved(swing: number): string {
  return `Couldn't save the swing, so it's back to ${swing}. Try again.`;
}

/** The kit's swing: 50 (straight) to 75 */
export function useSwing({
  initialSwing = KIT_SWING_MIN,
  kitName,
  onMessage,
  onSaved,
}: UseSwingParams) {
  const { setValue, validate, value } = useKitNumber({
    initial: initialSwing,
    kitName,
    max: KIT_SWING_MAX,
    min: KIT_SWING_MIN,
    notSaved: swingNotSaved,
    onMessage,
    onSaved,
    send: () => globalThis.electronAPI?.updateKitSwing,
    what: "the swing",
  });
  return { setSwing: setValue, swing: value, validateSwing: validate };
}
