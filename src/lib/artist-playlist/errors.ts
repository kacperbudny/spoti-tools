export class SaveInProgressError extends Error {
  constructor() {
    super("A playlist for this artist is already being created");
    this.name = "SaveInProgressError";
  }
}
