import type { Session } from "electron";

/**
 * Refuse every permission the page could ask for: microphone, camera,
 * location, notifications and the rest. Romper uses none of them (playing
 * audio needs none), and Electron grants them all unless told otherwise.
 * The renderer is untrusted, so what it doesn't need it doesn't get (#907).
 */
export function refusePermissions(session: Session): void {
  session.setPermissionRequestHandler((_webContents, permission, callback) => {
    console.warn("[Security] Refused permission:", permission);
    callback(false);
  });
  session.setPermissionCheckHandler(() => false);
}
