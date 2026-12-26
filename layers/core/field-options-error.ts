/** Thrown by a field factory whose options cannot hold together; the message names the cause and the way out. */
export class FieldOptionsError extends Error {
  override name = "FieldOptionsError";
}
