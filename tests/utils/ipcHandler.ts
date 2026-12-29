import { ipcMain } from "electron";
import { vi } from "vitest";

// Each caller's answer has its own shape
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (event: unknown, ...args: unknown[]) => any;

/** The channels registered so far, in order */
export function ipcChannels(): string[] {
  return vi.mocked(ipcMain.handle).mock.calls.map(([name]) => name);
}

/**
 * The handler last registered for `channel`, taking the arguments the
 * renderer sends. The test mocks Electron with
 * `{ ipcMain: { handle: vi.fn() } }` and registers the handlers first.
 */
export function ipcHandler(channel: string, event: unknown = {}) {
  const handler = vi
    .mocked(ipcMain.handle)
    .mock.calls.filter(([name]) => name === channel)
    .at(-1)?.[1] as Handler | undefined;
  if (!handler) throw new Error(`No handler for ${channel}`);
  return (...args: unknown[]) => handler(event, ...args);
}
