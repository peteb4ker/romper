// @vitest-environment node
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { version } = require("../../package.json") as { version: string };
const config = require("../../forge.config.cjs") as {
  makers: { config?: Record<string, unknown>; name: string }[];
};

const dmgConfig = config.makers.find(
  (maker) => maker.name === "@electron-forge/maker-dmg",
)?.config;

describe("[Q-05] forge.config.cjs DMG maker", () => {
  it("titles the installer volume with the package version (#705)", () => {
    expect(dmgConfig?.title).toBe(`Romper ${version}`);
    expect(dmgConfig?.title).not.toContain("${");
  });

  it("keeps the volume name within appdmg's 27-character limit", () => {
    expect(String(dmgConfig?.title).length).toBeLessThanOrEqual(27);
  });

  it("keeps the DMG file name unversioned", () => {
    expect(dmgConfig?.name).toBe("Romper");
  });
});

describe("[Q-03] forge.config.cjs fuses", () => {
  const { FuseV1Options } = require("@electron/fuses") as {
    FuseV1Options: Record<string, number>;
  };
  const fuses = (
    config as unknown as {
      plugins: { fusesConfig?: Record<string, unknown> }[];
    }
  ).plugins.find((plugin) => plugin.fusesConfig)?.fusesConfig;

  // GHSA-378q-8jmr-34x8: on by default, it lets a file:// page read any
  // local file
  it("gives file:// pages no extra privileges", () => {
    expect(fuses?.[FuseV1Options.GrantFileProtocolExtraPrivileges]).toBe(false);
  });

  it("keeps the binary from running as Node", () => {
    expect(fuses?.[FuseV1Options.RunAsNode]).toBe(false);
    expect(fuses?.[FuseV1Options.EnableNodeOptionsEnvironmentVariable]).toBe(
      false,
    );
    expect(fuses?.[FuseV1Options.EnableNodeCliInspectArguments]).toBe(false);
  });
});
