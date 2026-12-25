/** The user cancelled setup. Not an error to show. */
export class SetupCancelledError extends Error {
  constructor() {
    super("Setup cancelled");
    this.name = "SetupCancelledError";
  }
}
