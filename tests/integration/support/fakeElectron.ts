interface FolderDialogOptions {
  defaultPath?: string;
  message: string;
  title: string;
}

// The electron module as main sees it in an integration test: it keeps the
// IPC handlers main registers, what main pushes to the window and what it
// asks for in a folder dialog. Use it with
//
//   vi.mock("electron", async () =>
//     (await import("./support/fakeElectron.js")).electronModule());
type Handler = (event: unknown, ...args: unknown[]) => unknown;

export const fakeElectron = {
  /** The folder dialogs main opened, and the folder picked (null cancels) */
  dialog: {
    answer: null as null | string,
    asked: [] as FolderDialogOptions[],
  },
  handlers: new Map<string, Handler>(),
  /** What main sent to the window */
  pushes: [] as { channel: string; payload: unknown }[],
  /** Forget everything. Call it in beforeEach, before main registers. */
  reset() {
    this.dialog.answer = null;
    this.dialog.asked.length = 0;
    this.handlers.clear();
    this.pushes.length = 0;
    this.userData = "/nonexistent";
  },
  /** Where main keeps its settings file */
  userData: "/nonexistent",
};

export function electronModule() {
  return {
    app: {
      getPath: () => fakeElectron.userData,
      getVersion: () => "0.0.0-test",
      isPackaged: false,
      quit: () => undefined,
    },
    BrowserWindow: {
      getAllWindows: () => [
        {
          isDestroyed: () => false,
          webContents: {
            send: (channel: string, payload: unknown) =>
              fakeElectron.pushes.push({ channel, payload }),
          },
        },
      ],
    },
    dialog: {
      showOpenDialog: async (options: FolderDialogOptions) => {
        const { answer, asked } = fakeElectron.dialog;
        asked.push(options);
        return answer === null
          ? { canceled: true, filePaths: [] }
          : { canceled: false, filePaths: [answer] };
      },
    },
    ipcMain: {
      handle: (channel: string, handler: Handler) => {
        fakeElectron.handlers.set(channel, handler);
      },
      on: () => undefined,
      removeHandler: (channel: string) => fakeElectron.handlers.delete(channel),
    },
    shell: { openExternal: () => undefined, showItemInFolder: () => undefined },
  };
}

/** Call main's handler for `channel`, as the renderer would */
export async function invoke<T = unknown>(
  channel: string,
  ...args: unknown[]
): Promise<T> {
  const handler = fakeElectron.handlers.get(channel);
  if (!handler) throw new Error(`no handler for ${channel}`);
  return (await handler({}, ...args)) as T;
}
