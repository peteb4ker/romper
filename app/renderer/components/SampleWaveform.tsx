import { NO_SAMPLE_EDIT, type SampleEdit } from "@romper/shared/sampleEdit";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type {
  PlaySlot,
  SlotPlayer,
} from "./hooks/kit-management/slotPlaybackStore";
import type { PlayOptions } from "./kitTypes";

import { editedAudio } from "../utils/editedAudio";
import {
  loadSampleAudio,
  SampleAudioDecodeError,
} from "../utils/sampleAudioCache";
import { getSharedAudioContext } from "../utils/sharedAudioContext";
import { toContextTime } from "./audioClock";
import { useLatestRef } from "./hooks/shared/useLatestRef";
import { clearVoiceLevel, setVoiceLevel } from "./led-matrix/audioLevels";
import { bufferForVoice, mixOutputToMono } from "./monoMixdown";
import { playWithoutSlot, type SlotSound, startSlotSound } from "./slotSound";
import { useWaveformPainter } from "./waveformDrawing";

interface SampleWaveformProps {
  /** The sample's trim and tuning: it's drawn and played with them */
  edit?: SampleEdit;
  /** The file's own sample rate, which its trim is counted in */
  fileRate?: number;
  /**
   * Per-sample gain trim in dB (-24 to +12, 0 = unity); unset plays at 0 dB.
   * Null means the gain couldn't be read, so the sample doesn't play (#636).
   */
  gainDb?: null | number;
  // Secure API - uses kit/voice/slot identifiers
  kitName: string;
  /** The slot's sample as trimmed and tuned, once loaded; null if there's none */
  onAudio?: (buffer: AudioBuffer | null) => void;
  onError?: (error: string) => void;
  onPlayingChange?: (playing: boolean) => void;

  playOptions?: PlayOptions; // region and start time (sequencer); whole sample, now, if unset
  /**
   * Whether the voice plays stereo: it's in a stereo pair, as the write
   * makes it. Off, a stereo sample plays mixed down to mono, as the card
   * gets it (#569).
   */
  playsStereo: boolean;
  playTrigger: number; // increment to trigger play externally
  /**
   * Hands over the slot's player, which plays it without a render, for the
   * sequencer (#900). Called on mount; returns what to call on unmount.
   */
  registerPlayer?: (player: SlotPlayer) => () => void;
  /**
   * The file in the slot (`slotSampleSource`), or null until it's known.
   * When another file takes the slot, the slot reloads (#575).
   */
  sampleSource?: null | string;
  slotNumber: number;
  stopTrigger?: number; // increment to trigger stop externally
  voiceColor?: string; // CSS color or var(--voice-N) reference
  voiceNumber: number;
  volume?: number; // 0-100, applied via GainNode
}

function computeRms(
  analyser: AnalyserNode,
  dataArray: Uint8Array<ArrayBuffer>,
): number {
  analyser.getByteTimeDomainData(dataArray);
  let sum = 0;
  for (const datum of dataArray) {
    const sample = (datum - 128) / 128;
    sum += sample * sample;
  }
  return Math.sqrt(sum / dataArray.length);
}

/** The sound heard at `now`: the latest that has started */
function lastStarted(sounds: SlotSound[], now: number): SlotSound | undefined {
  let latest: SlotSound | undefined;
  for (const sound of sounds) if (sound.startTime <= now) latest = sound;
  return latest;
}

const SampleWaveform: React.FC<SampleWaveformProps> = ({
  edit = NO_SAMPLE_EDIT,
  fileRate,
  gainDb,
  kitName,
  onAudio,
  onError,
  onPlayingChange,
  playOptions,
  playsStereo,
  playTrigger,
  registerPlayer,
  sampleSource,
  slotNumber,
  stopTrigger,
  voiceColor,
  voiceNumber,
  volume,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // The decoded file, with the context it was decoded in
  const [file, setFile] = useState<{
    buffer: AudioBuffer;
    ctx: AudioContext;
  } | null>(null);
  // The sample as it's trimmed and tuned: what the slot draws and plays
  const { trimEndFrames, trimStartFrames, tuneCents } = edit;
  const loaded = useMemo(
    () =>
      file && {
        buffer: editedAudio(
          file.ctx,
          file.buffer,
          { trimEndFrames, trimStartFrames, tuneCents, tuneKey: null },
          fileRate,
        ),
        ctx: file.ctx,
      },
    [file, fileRate, trimEndFrames, trimStartFrames, tuneCents],
  );
  const audioBuffer = loaded?.buffer ?? null;
  const [isPlaying, setIsPlaying] = useState(false);
  // Draws the waveform; a playing frame draws only the playhead
  const paint = useWaveformPainter(canvasRef, voiceColor);
  // The playhead (0..1) while a sample plays, null when stopped. Frames
  // draw it straight to the canvas, without rendering.
  const playheadRef = useRef<null | number>(null);
  const audioBufferRef = useLatestRef(audioBuffer);
  // Counts reloads for another file taking the slot (#575)
  const [fileChanges, setFileChanges] = useState(0);
  // The file the loaded audio is from, once known
  const loadedSourceRef = useRef(sampleSource ?? null);
  // This slot's sounds, oldest first. The sequencer schedules ahead, so
  // several can wait behind the one that's sounding (#900).
  const soundsRef = useRef<SlotSound[]>([]);
  const animationRef = useRef<null | number>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  // The kit whose sample here has loaded, or turned out not to
  const settledKitRef = useRef<null | string>(null);
  // The sample couldn't be loaded, or the slot is empty
  const nothingLoadedRef = useRef(false);
  const gainNodeRef = useRef<GainNode | null>(null);
  const analyserLRef = useRef<AnalyserNode | null>(null);
  const analyserRRef = useRef<AnalyserNode | null>(null);
  const analyserDataLRef = useRef<null | Uint8Array<ArrayBuffer>>(null);
  const analyserDataRRef = useRef<null | Uint8Array<ArrayBuffer>>(null);
  // Whether the meters were built for two channels
  const metersStereoRef = useRef(false);
  // The last stopTrigger this slot acted on, starting at the value it
  // mounted with. It's counted per slot like playTrigger, so an old stop
  // must not silence a sound the sequencer starts later.
  const handledStopTriggerRef = useRef(stopTrigger);
  // The last playTrigger this slot acted on, starting at the value it
  // mounted with. Triggers are counted per slot ("voice:slot") and outlive
  // the sample in it, so a sample that moves into a played slot, or a slot
  // shown again after a kit change, mounts with a count above 0 and must not
  // play until it is triggered.
  const handledPlayTriggerRef = useRef(playTrigger);
  // Latest play options, read when a choke arrives
  const playOptionsRef = useLatestRef(playOptions);

  // Disconnect this slot's volume and meter nodes from the shared context.
  // They are connected to its output, so they would otherwise live (and
  // keep processing) for as long as the app runs.
  const releaseMeters = useCallback(() => {
    gainNodeRef.current?.disconnect();
    gainNodeRef.current = null;
    analyserLRef.current = null;
    analyserRRef.current = null;
    analyserDataLRef.current = null;
    analyserDataRRef.current = null;
    metersStereoRef.current = false;
  }, []);

  // Load the slot's audio, decoded once and shared through the cache (#478)
  useEffect(() => {
    let cancelled = false;
    nothingLoadedRef.current = false;

    // Use secure API with kit/voice/slot identifiers
    if (!globalThis.electronAPI?.getSampleAudioBuffer) {
      if (onError) onError("Sample audio buffer API not available");
      return;
    }

    const where = `kit=${kitName}, voice=${voiceNumber}, slot=${slotNumber}`;

    const load = async () => {
      const ctx = getSharedAudioContext();
      let buf: AudioBuffer | null;
      try {
        buf = await loadSampleAudio(
          { kitName, sampleSource, slotNumber, voiceNumber },
          ctx,
        );
      } catch (err) {
        if (cancelled) return;
        if (err instanceof SampleAudioDecodeError) {
          // A file Romper can't read: its slot is labelled and the kit
          // quarantined (#537), so this isn't a background failure
          console.warn(
            `[SampleWaveform] Can't decode sample: ${where}:`,
            err.cause,
          );
        } else {
          // Logged for debugging, without a user-facing error for missing samples
          console.warn(`[SampleWaveform] Sample not found: ${where}:`, err);
        }
        settledKitRef.current = kitName;
        nothingLoadedRef.current = true;
        setFile(null);
        onAudio?.(null);
        return;
      }
      if (cancelled) return;
      settledKitRef.current = kitName;
      // Null for an empty slot
      if (!buf) {
        nothingLoadedRef.current = true;
        setFile(null);
        onAudio?.(null);
        return;
      }
      // The new sample may have another channel count, so its meters are
      // rebuilt on first play
      releaseMeters();
      audioCtxRef.current = ctx;
      setFile({ buffer: buf, ctx });
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [kitName, voiceNumber, slotNumber, fileChanges]); // eslint-disable-line react-hooks/exhaustive-deps -- onError and onAudio intentionally excluded to prevent infinite loops; sampleSource is a cache hint, and a new file reloads through fileChanges

  // Move the playhead (null when stopped) and draw it
  const showPlayhead = useCallback(
    (position: null | number) => {
      playheadRef.current = position;
      const buffer = audioBufferRef.current;
      if (buffer) paint(buffer, position);
    },
    [audioBufferRef, paint],
  );

  // Nothing sounds or waits to: show the slot stopped
  const showStopped = useCallback(() => {
    setIsPlaying(false);
    showPlayhead(null);
    clearVoiceLevel(voiceNumber);
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
  }, [voiceNumber, showPlayhead]);

  // Stop everything this slot plays. `stopAt` (context time) lets a choke
  // land exactly when the next scheduled sound starts, instead of leaving a
  // gap before it.
  const stopPlayback = useCallback(
    (stopAt?: number) => {
      // Sounds stay in the voice-choke registry until they have gone quiet,
      // so Stop can still silence them (#908)
      for (const { sound } of soundsRef.current) sound.stop(stopAt);
      soundsRef.current = [];
      showStopped();
    },
    [showStopped],
  );

  // Another file in the slot: a delete or move shifted the samples after
  // it up a slot, or a replace kept its row, so a same-named file can
  // arrive with the slot and its key unchanged. Stop the file that left
  // and load the one that came (#575). Learning which file is loaded isn't
  // a change: a slot shows before the kit's sample rows arrive.
  useEffect(() => {
    if (sampleSource == null) return;
    const loaded = loadedSourceRef.current;
    loadedSourceRef.current = sampleSource;
    if (loaded == null || loaded === sampleSource) return;
    stopPlayback();
    setFileChanges((n) => n + 1);
  }, [sampleSource, stopPlayback]);

  // What the voice plays. A mono voice's output mixes a stereo sample down
  // as it plays (#569); see bufferForVoice.
  const playBuffer = useMemo(
    () =>
      loaded ? bufferForVoice(loaded.ctx, loaded.buffer, playsStereo) : null,
    [loaded, playsStereo],
  );
  const isStereo =
    playsStereo && playBuffer !== null && playBuffer.numberOfChannels >= 2;

  // The slot's volume and VU meters, created once per context and reused.
  // Creating meters per trigger leaked thousands of connected nodes a
  // minute under the sequencer. Meters show what plays, so linking
  // or unlinking the voice rebuilds them.
  const slotOutput = useCallback(
    (ctx: AudioContext): GainNode => {
      if (gainNodeRef.current && metersStereoRef.current !== isStereo) {
        releaseMeters();
      }
      if (gainNodeRef.current) return gainNodeRef.current;
      metersStereoRef.current = isStereo;
      const gain = ctx.createGain();
      if (!isStereo) mixOutputToMono(gain);
      gain.connect(ctx.destination);
      gainNodeRef.current = gain;
      const analyserL = ctx.createAnalyser();
      analyserL.fftSize = 256;
      analyserLRef.current = analyserL;
      analyserDataLRef.current = new Uint8Array(analyserL.frequencyBinCount);
      if (isStereo) {
        const analyserR = ctx.createAnalyser();
        analyserR.fftSize = 256;
        analyserRRef.current = analyserR;
        analyserDataRRef.current = new Uint8Array(analyserR.frequencyBinCount);
        const splitter = ctx.createChannelSplitter(2);
        gain.connect(splitter);
        splitter.connect(analyserL, 0);
        splitter.connect(analyserR, 1);
      } else {
        gain.connect(analyserL);
      }
      return gain;
    },
    [isStereo, releaseMeters],
  );

  // Follow the sound that's heard now: its playhead and level. Runs while
  // any of the slot's sounds plays or waits to.
  const animate = useCallback(
    function frame(ctx: AudioContext) {
      const now = ctx.currentTime;
      soundsRef.current = soundsRef.current.filter((s) => s.endsAt > now);
      if (soundsRef.current.length === 0) {
        showStopped();
        return;
      }
      const heard = lastStarted(soundsRef.current, now);
      const buffer = audioBufferRef.current;
      if (heard && buffer) {
        // Report RMS levels for the VU meter
        const left =
          analyserLRef.current && analyserDataLRef.current
            ? computeRms(analyserLRef.current, analyserDataLRef.current)
            : 0;
        const right =
          analyserRRef.current && analyserDataRRef.current
            ? computeRms(analyserRRef.current, analyserDataRRef.current)
            : left;
        setVoiceLevel(voiceNumber, { isStereo: heard.isStereo, left, right });
        const position =
          (heard.offset + now - heard.startTime) / buffer.duration;
        showPlayhead(Math.min(position, 1));
      }
      animationRef.current = requestAnimationFrame(() => frame(ctx));
    },
    [audioBufferRef, showPlayhead, showStopped, voiceNumber],
  );

  // Start or schedule the sample. Undefined when there's nothing to play:
  // no audio yet, or a gain that couldn't be read (#636).
  const play = useCallback<PlaySlot>(
    (atVolume, options) => {
      const ctx = audioCtxRef.current;
      if (!playBuffer || !ctx || gainDb === null) return undefined;
      // Suspended, or interrupted by the OS (sleep, an output device
      // change): it stays silent until it's resumed
      if (ctx.state !== "running") {
        void ctx.resume().catch(() => {
          // Nothing more to do; onstatechange has logged it
        });
      }
      const output = slotOutput(ctx);
      const { handle, sound } = startSlotSound({
        buffer: playBuffer,
        ctx,
        gainDb: gainDb ?? 0,
        isStereo,
        onOver: (over) => {
          const left = soundsRef.current.filter((s) => s !== over);
          if (left.length === soundsRef.current.length) return;
          soundsRef.current = left;
          if (left.length === 0) showStopped();
        },
        options,
        output,
        voiceNumber,
        volume: atVolume,
      });
      soundsRef.current.push(sound);
      setIsPlaying(true);
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      animate(ctx);
      return handle;
    },
    [
      animate,
      gainDb,
      isStereo,
      playBuffer,
      showStopped,
      slotOutput,
      voiceNumber,
    ],
  );

  // Play when playTrigger counts up (a click or a key in the kit editor)
  useEffect(() => {
    // A gain that couldn't be read plays nothing, then or later (#636)
    if (gainDb === null) {
      handledPlayTriggerRef.current = playTrigger;
      return;
    }
    if (!playBuffer || !audioCtxRef.current) return;
    // Play only on a new trigger: not on mount, and not again when the
    // buffer reloads
    if (playTrigger === handledPlayTriggerRef.current) return;
    handledPlayTriggerRef.current = playTrigger;
    // Snapshot current stopTrigger so the stop effect won't kill this
    // freshly started source if both triggers changed in the same batch.
    handledStopTriggerRef.current = stopTrigger;
    play(volume, playOptions);
  }, [playTrigger, playBuffer]); // eslint-disable-line react-hooks/exhaustive-deps -- stopTrigger read for snapshot only, not as a dependency

  // Give up the slot's sounds, so they play on after another kit takes the
  // slot, and hand over a player for the sample that needs no slot
  const letGo = useCallback((): PlaySlot | undefined => {
    const ctx = audioCtxRef.current;
    const output = gainNodeRef.current;
    if (ctx && output && soundsRef.current.length > 0) {
      const left =
        Math.max(...soundsRef.current.map((s) => s.endsAt)) - ctx.currentTime;
      gainNodeRef.current = null;
      setTimeout(() => output.disconnect(), left * 1000 + 100);
    }
    soundsRef.current = [];
    showStopped();
    if (!playBuffer || !ctx || gainDb === null) return undefined;
    const sample = { buffer: playBuffer, ctx, gainDb: gainDb ?? 0, isStereo };
    return (atVolume, options) =>
      playWithoutSlot(sample, voiceNumber, atVolume, options);
  }, [gainDb, isStereo, playBuffer, showStopped, voiceNumber]);

  // The sequencer plays through this, without a render (#900)
  const playRef = useLatestRef(play);
  const letGoRef = useLatestRef(letGo);
  const gainUnreadableRef = useLatestRef(gainDb === null);
  useEffect(
    () =>
      registerPlayer?.({
        isSilent: () => nothingLoadedRef.current || gainUnreadableRef.current,
        letGo: () => letGoRef.current(),
        loadedKit: () => settledKitRef.current,
        play: (...args) => playRef.current(...args),
      }),
    [gainUnreadableRef, letGoRef, registerPlayer, playRef],
  );

  // Stop playback when stopTrigger changes (voice choke or manual stop)
  useEffect(() => {
    // Stop only on a new trigger. If the play effect just ran in this render
    // cycle, it already recorded this one, so the new sound plays on.
    if (stopTrigger === handledStopTriggerRef.current) return;
    handledStopTriggerRef.current = stopTrigger;
    if (!isPlaying) return;
    // A choke from a scheduled sequencer trigger carries its start time
    const ctx = audioCtxRef.current;
    stopPlayback(
      ctx ? toContextTime(ctx, playOptionsRef.current?.stopAt) : undefined,
    );
  }, [stopTrigger, isPlaying, playOptionsRef, stopPlayback]);

  // Notify parent about playing state changes
  useEffect(() => {
    if (onPlayingChange) onPlayingChange(isPlaying);
  }, [isPlaying]); // eslint-disable-line react-hooks/exhaustive-deps -- onPlayingChange intentionally excluded to prevent infinite loops

  // Another row draws the slot's audio too: hand it over as it plays
  const onAudioRef = useLatestRef(onAudio);
  useEffect(() => {
    if (audioBuffer) onAudioRef.current?.(audioBuffer);
  }, [audioBuffer, onAudioRef]);

  // Draw the waveform when a sample loads, or is trimmed or tuned (or the
  // voice color changes).
  // While it plays, each frame draws only the playhead (showPlayhead).
  useEffect(() => {
    if (loaded) paint(loaded.buffer, playheadRef.current);
  }, [loaded, paint]);

  // Clean up on unmount. The shared context stays open for the other slots.
  useEffect(() => {
    return () => {
      stopPlayback();
      releaseMeters();
    };
  }, [stopPlayback, releaseMeters]);

  return (
    <div style={{ alignItems: "center", display: "flex" }}>
      <canvas
        className="align-middle"
        data-testid={`sample-waveform-${voiceNumber}-${slotNumber}`}
        height={36}
        ref={canvasRef}
        style={{
          display: "inline-block",
          height: 18,
          verticalAlign: "middle",
          width: 72,
        }}
        width={144}
      />
      {/* Remove inline error message, error is now shown via MessageDisplay */}
    </div>
  );
};

export default SampleWaveform;
