import { useCallback, useSyncExternalStore } from "react";

import type { PlayOptions, StopHandle } from "../../kitTypes";

/**
 * Plays a slot's sample at once, without a render in between (#900). Undefined
 * when the slot has nothing to play.
 */
export type PlaySlot = (
  volume: number | undefined,
  options: PlayOptions | undefined,
) => StopHandle | undefined;

/** One slot's playback, as its waveform and play button read it */
export interface SlotPlayback {
  /** Its decoded sample, once loaded */
  audio?: AudioBuffer;
  /** Region, start and stop times for the next or current play */
  options?: PlayOptions;
  /** The slot's waveform reports it's sounding */
  playing: boolean;
  /** Counts plays; each increment plays the slot */
  playTrigger: number;
  /** Counts stops (a choke or the Stop button); each increment stops it */
  stopTrigger: number;
  /** The level it last played at (0-100), if any */
  volume?: number;
}

/**
 * The kit editor's playback state per slot, keyed by `slotKey` ("voice:slot").
 * It lives outside React state, so a trigger re-renders only the
 * slots whose playback changed, and not the editor, its 48 slots and the
 * sequencer (#482). The `syncProgressStore` pattern, with a listener set
 * per slot.
 */
export interface SlotPlaybackStore {
  /** The slot's playback; the same object until it changes */
  get: (key: string) => SlotPlayback;
  /** Whether the slot's waveform has loaded that kit's sample, or can't */
  isLoaded: (key: string, kitName: string) => boolean;
  /**
   * Whether playing the slot would make no sound: its waveform has found
   * nothing to play. False while the sample still loads.
   */
  isSilent: (key: string) => boolean;
  /**
   * Another kit is about to take the slots: let every sound play on, and
   * return what plays the leaving kit's slots, by key.
   */
  letGo: () => (
    key: string,
    ...args: Parameters<PlaySlot>
  ) => ReturnType<PlaySlot>;
  /** Plays the slot straight away, if its waveform is mounted */
  play: (key: string, ...args: Parameters<PlaySlot>) => ReturnType<PlaySlot>;
  /** Called by the slot's waveform while it's mounted; returns the undo */
  registerPlayer: (key: string, player: SlotPlayer) => () => void;
  subscribe: (key: string, listener: () => void) => () => void;
  /**
   * Change a slot's playback. Its listeners hear only of a change: an
   * update that leaves every field as it was notifies no one.
   */
  update: (key: string, change: (slot: SlotPlayback) => SlotPlayback) => void;
}

/** What a slot's waveform offers the sequencer while it's mounted */
export interface SlotPlayer {
  /**
   * There's nothing to play: the file is missing or can't be read, or its
   * gain couldn't be read. False while the sample still loads.
   */
  isSilent: () => boolean;
  /**
   * Give up the sounds it started, so they play on, and return a player for
   * its sample that works once the slot holds another one. Undefined when
   * the slot has nothing to play.
   */
  letGo: () => PlaySlot | undefined;
  /** The kit whose sample it has loaded, or failed to load */
  loadedKit: () => null | string;
  play: PlaySlot;
}

/** A slot nothing has played: what every slot reads until it's triggered */
export const IDLE_SLOT: SlotPlayback = Object.freeze({
  playing: false,
  playTrigger: 0,
  stopTrigger: 0,
});

export function createSlotPlaybackStore(): SlotPlaybackStore {
  const slots = new Map<string, SlotPlayback>();
  const listeners = new Map<string, Set<() => void>>();
  const players = new Map<string, SlotPlayer>();

  return {
    get: (key) => slots.get(key) ?? IDLE_SLOT,
    isLoaded: (key, kitName) => players.get(key)?.loadedKit() === kitName,
    isSilent: (key) => players.get(key)?.isSilent() ?? false,
    letGo: () => {
      const leaving = new Map(
        [...players].map(([key, player]) => [key, player.letGo()] as const),
      );
      return (key, volume, options) => leaving.get(key)?.(volume, options);
    },
    play: (key, volume, options) => players.get(key)?.play(volume, options),
    registerPlayer: (key, player) => {
      players.set(key, player);
      return () => {
        if (players.get(key) === player) players.delete(key);
      };
    },
    subscribe: (key, listener) => {
      let keyListeners = listeners.get(key);
      if (!keyListeners) {
        keyListeners = new Set();
        listeners.set(key, keyListeners);
      }
      keyListeners.add(listener);
      return () => {
        keyListeners.delete(listener);
        if (keyListeners.size === 0) listeners.delete(key);
      };
    },
    update: (key, change) => {
      const prev = slots.get(key) ?? IDLE_SLOT;
      const next = change(prev);
      if (sameSlot(prev, next)) return;
      slots.set(key, next);
      listeners.get(key)?.forEach((listener) => listener());
    },
  };
}

/** A slot's playback, re-rendering the caller only when that slot's changes */
export function useSlotPlayback(
  store: SlotPlaybackStore,
  key: string,
): SlotPlayback {
  const subscribe = useCallback(
    (listener: () => void) => store.subscribe(key, listener),
    [store, key],
  );
  const getSnapshot = useCallback(() => store.get(key), [store, key]);
  return useSyncExternalStore(subscribe, getSnapshot);
}

function sameSlot(a: SlotPlayback, b: SlotPlayback): boolean {
  return (
    a.audio === b.audio &&
    a.options === b.options &&
    a.playing === b.playing &&
    a.playTrigger === b.playTrigger &&
    a.stopTrigger === b.stopTrigger &&
    a.volume === b.volume
  );
}
