import { STATUS_CODES } from "node:http";

const REQUEST_ID = /^[\w-]{1,64}$/;

/** What a page tells a visitor's browser about an error: the status with its standard text and, for a support request, the id of the failed request. */
export interface PublicError {
  statusCode: number;
  statusMessage: string;
  message: string;
  data?: { requestId: string };
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
}

/** Reduces an error to its {@link PublicError}: a message, `data` or a status text of another server can carry addresses and keys. */
export function publicError(error: unknown): PublicError {
  const status = Number(field(error, "statusCode") ?? field(error, "status"));
  const statusCode = status >= 400 && status <= 599 ? status : 500;
  const text = STATUS_CODES[statusCode] ?? "Error";
  const requestId = field(field(error, "data"), "requestId");
  return { statusCode, statusMessage: text, message: text, ...(typeof requestId === "string" && REQUEST_ID.test(requestId) ? { data: { requestId } } : {}) };
}
