import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

/** macOS's names for the file systems SD cards come formatted with */
export type CardFormat = "ExFAT" | "MS-DOS FAT32";

/**
 * A virtual SD card: a disk image with a partition table and one FAT32 or
 * exFAT volume, mounted in /Volumes by the driver macOS uses for a real
 * card. Unlike a temp folder it can really fill up, be pulled out, and
 * change file names and add `._` files the way a card does. It can't show
 * a real card's speed, its reader, or how the Rample reads it.
 *
 * macOS only: `hdiutil` makes and mounts it without administrator rights.
 */
export class VirtualCard {
  /** The file {@link fillLeaving} takes up space with */
  static readonly BALLAST = "ballast.bin";

  /** Where the card is mounted, while it's in */
  readonly path: string;
  private device: null | string = null;

  private get image() {
    return path.join(this.dir, "card.dmg");
  }

  private constructor(
    /** The volume's name, unique so no other card shares its mount folder */
    readonly name: string,
    private readonly dir: string,
  ) {
    this.path = path.join("/Volumes", name);
  }

  /** Make a card and put it in */
  static async create(
    format: CardFormat = "MS-DOS FAT32",
    sizeMb = 64,
  ): Promise<VirtualCard> {
    const dir = await fs.promises.mkdtemp(
      path.join(os.tmpdir(), "romper-virtual-card-"),
    );
    // Capitals, and within FAT's 11 characters
    const name = `RMP${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const card = new VirtualCard(name, dir);
    try {
      // prettier-ignore
      await retry(() => run("hdiutil", [
        "create", "-ov", "-size", `${sizeMb}m`, "-fs", format,
        "-layout", "MBRSPUD", "-volname", name, card.image,
      ]));
      await card.insert();
    } catch (error) {
      await card.destroy();
      throw error;
    }
    return card;
  }

  /** Take the card out, if it's in, and delete it */
  async destroy(): Promise<void> {
    await this.pullOut();
    await fs.promises.rm(this.dir, { force: true, recursive: true });
  }

  /**
   * Take up the card's space with a file Romper leaves alone, until less
   * than `bytes` more fit
   */
  async fillLeaving(bytes: number): Promise<void> {
    const { bavail, bsize } = await fs.promises.statfs(this.path);
    const file = await fs.promises.open(
      path.join(this.path, VirtualCard.BALLAST),
      "a",
    );
    try {
      const chunk = Buffer.alloc(1024 * 1024, 1);
      let left = Math.max(0, bavail - Math.floor(bytes / bsize)) * bsize;
      while (left > 0) {
        const { bytesWritten } = await file.write(
          chunk,
          0,
          Math.min(left, chunk.length),
        );
        left -= bytesWritten;
      }
      await file.sync();
    } finally {
      await file.close();
    }
  }

  /** Bytes free on the card */
  async free(): Promise<number> {
    const { bavail, bsize } = await fs.promises.statfs(this.path);
    return bavail * bsize;
  }

  /** Put the card (back) in */
  async insert(): Promise<void> {
    // -nobrowse keeps Finder and Spotlight off it
    const { stdout } = await retry(() =>
      run("hdiutil", ["attach", "-nobrowse", this.image]),
    );
    this.device = /^\/dev\/disk\d+/m.exec(stdout)?.[0] ?? null;
    if (!this.device || !stdout.includes(this.path)) {
      throw new Error(`The virtual card didn't mount: ${stdout}`);
    }
  }

  /** Every file on the card but macOS's own, as relative paths, sorted */
  async list(): Promise<string[]> {
    const entries = await fs.promises.readdir(this.path, {
      recursive: true,
      withFileTypes: true,
    });
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) =>
        path.relative(this.path, path.join(entry.parentPath, entry.name)),
      )
      .filter((file) => !/^\.(fseventsd|Spotlight-V100|Trashes)/.test(file))
      .sort();
  }

  /**
   * Pull the card out without ejecting it: the volume goes away at once,
   * whatever has files open on it
   */
  async pullOut(): Promise<void> {
    if (!this.device) return;
    const device = this.device;
    await retry(() => run("hdiutil", ["detach", "-force", device]));
    this.device = null;
  }
}

/** `hdiutil` says "Resource busy" now and then on a loaded machine */
async function retry<T>(attempt: () => Promise<T>, times = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await attempt();
    } catch (error) {
      if (i >= times) throw error;
      await new Promise((resolve) => setTimeout(resolve, i * 1000));
    }
  }
}
