const NETWORK_CODE = /^(?:E(?:CONN(?:REFUSED|RESET|ABORTED)|HOSTUNREACH|HOSTDOWN|NETUNREACH|NETDOWN|TIMEDOUT|PIPE|NOTFOUND|AI_[A-Z]+)|UND_ERR_[A-Z_]+|ERR_(?:TLS|SSL)_[A-Z_]+|CERT_[A-Z_]+)$/;
const NETWORK_ERRORS: ReadonlySet<unknown> = new Set(["FetchError", "TimeoutError"]);
const DEPTH = 5;

function isSource(error: object): boolean {
  const code: unknown = Reflect.get(error, "code");
  if (typeof code === "string" && NETWORK_CODE.test(code)) return true;
  if (NETWORK_ERRORS.has(Reflect.get(error, "name")) || Reflect.get(error, "reached") === false) return true;
  const status: unknown = Reflect.get(error, "statusCode") ?? Reflect.get(error, "status");
  return typeof status === "number" && status >= 500 && Reflect.get(error, "unhandled") !== true;
}

/**
 * Whether a render failed because a data source did not answer or refused to: a network error, a failed fetch or an
 * answer with a status from 500, also as the cause of another error. An error of the code itself is none.
 */
export function isSourceError(error: unknown, depth = 0): boolean {
  if (typeof error !== "object" || error === null || depth > DEPTH) return false;
  if (isSource(error)) return true;
  const inner: unknown[] = error instanceof AggregateError ? error.errors : [];
  return [Reflect.get(error, "cause"), ...inner].some((next) => isSourceError(next, depth + 1));
}
