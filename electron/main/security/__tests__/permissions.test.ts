import type { Session } from "electron";

import { afterEach, describe, expect, it, vi } from "vitest";

import { refusePermissions } from "../permissions.js";

describe("[Q-03] refusePermissions (#907)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function handlers() {
    const session = {
      setPermissionCheckHandler: vi.fn(),
      setPermissionRequestHandler: vi.fn(),
    };
    refusePermissions(session as unknown as Session);
    return {
      check: session.setPermissionCheckHandler.mock.calls[0][0],
      request: session.setPermissionRequestHandler.mock.calls[0][0],
    };
  }

  it.each(["media", "geolocation", "notifications", "midiSysex"])(
    "refuses %s, asked for or checked",
    (permission) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const { check, request } = handlers();
      const callback = vi.fn();

      request(null, permission, callback);

      expect(callback.mock.calls).toEqual([[false]]);
      expect(check(null, permission, "file://")).toBe(false);
    },
  );
});
