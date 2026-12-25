import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/**
 * Waits for the picker titled `item 2`, then types `item 3` into its "Go to
 * the folder" sheet and presses Open, or presses Esc when that's empty. It
 * finishes once no picker with that title is open, so a second one opened
 * by mistake fails it. System Events can fail a look at a window that's
 * just opening or closing, so each wait looks again until its time is up.
 */
const ANSWER_PICKER = `
on run argv
  set appId to (item 1 of argv) as integer
  set pickerTitle to item 2 of argv
  set folderPath to item 3 of argv
  tell application "System Events"
    set romper to first process whose unix id is appId
    my waitFor(romper, pickerTitle, true, "open")
    set frontmost of romper to true
    delay 0.5
    if folderPath is "" then
      key code 53
    else
      keystroke "g" using {command down, shift down}
      my waitForSheet(romper, pickerTitle, true)
      delay 0.5
      keystroke folderPath
      delay 1
      key code 36
      my waitForSheet(romper, pickerTitle, false)
      delay 0.5
      key code 36
    end if
    my waitFor(romper, pickerTitle, false, "close")
  end tell
end run

on waitFor(romper, pickerTitle, wanted, what)
  tell application "System Events"
    repeat 75 times
      try
        if (exists window pickerTitle of romper) is wanted then return
      end try
      delay 0.2
    end repeat
  end tell
  error "The picker didn't " & what
end waitFor

on waitForSheet(romper, pickerTitle, wanted)
  tell application "System Events"
    repeat 75 times
      try
        if (exists sheet 1 of window pickerTitle of romper) is wanted then return
      end try
      delay 0.2
    end repeat
  end tell
  error "The picker's Go to Folder sheet didn't open or close"
end waitForSheet
`;

/** Why a test that uses {@link answerMacPicker} can't run here, or false */
export const cantDriveMacPicker = (): boolean =>
  process.platform !== "darwin" || !process.env.CI;

/**
 * Answer the real macOS folder picker the app `pid` has open, by keyboard,
 * as a person would. `folder` null cancels it. Playwright can't reach
 * native dialogs, so System Events does it.
 *
 * CI only: the keys go to whichever app is in front, and on someone's own
 * Mac that could be what they're typing in. It would also need the
 * Accessibility permission, which GitHub's Macs come with.
 */
export async function answerMacPicker(
  pid: number,
  title: string,
  folder: null | string,
): Promise<void> {
  await run(
    "osascript",
    ["-e", ANSWER_PICKER, String(pid), title, folder ?? ""],
    {
      timeout: 60_000,
    },
  );
}
