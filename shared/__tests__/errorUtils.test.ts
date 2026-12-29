import { describe, expect, it } from "vitest";

import { getErrorMessage } from "../errorUtils";

describe("getErrorMessage", () => {
  it.each([new Error("disk full"), new TypeError("disk full")])(
    "gives the message of a %s",
    (error) => {
      expect(getErrorMessage(error)).toBe("disk full");
    },
  );

  it.each([
    ["Simple string error", "Simple string error"],
    [null, "null"],
    [undefined, "undefined"],
    [404, "404"],
    [new Error(""), ""],
    [["error1", "error2"], "error1,error2"],
    [{ message: "not an Error" }, "[object Object]"],
  ])("gives the text of %j", (value, text) => {
    expect(getErrorMessage(value)).toBe(text);
  });
});
