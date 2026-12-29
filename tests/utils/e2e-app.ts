// Launching the built app from an e2e spec.
import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from "playwright";

import { appEnv } from "./e2e-app-env";

/** The app's window, once it shows the kits. */
export async function kitsWindow(app: ElectronApplication): Promise<Page> {
  const window = await app.firstWindow();
  await window.waitForSelector('[data-testid="kits-view"]', {
    timeout: 10000,
  });
  return window;
}

/**
 * Launch the built app with the runner's environment plus `env`: usually a
 * fixture's `testEnv.environment`.
 */
export function launchApp(
  env: Record<string, string> = {},
): Promise<ElectronApplication> {
  return electron.launch({
    args: ["dist/electron/main/index.js"],
    env: appEnv(env),
    timeout: 30000,
  });
}
