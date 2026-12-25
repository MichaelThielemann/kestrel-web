import { ApiError } from '#kestrel-core/app/utils/api-error'

/**
 * An upload that failed without an answer from kestrel or the host server: no answer at all (`NETWORK`, `ABORTED`,
 * `TIMEOUT` with status 0), or an answer that `answeredByServer` does not count as theirs, such as a proxy or
 * gateway page, also one written as JSON. Its code is
 * `PAYLOAD_TOO_LARGE` (413), `TIMEOUT` (408, 504), `UNAVAILABLE` (502, 503) or `HTTP`; `status` keeps the HTTP status.
 * A 2xx answer whose body is not a JSON object, or that arrived after a redirect away from the requested address
 * (a sign-in or block page), is an `HTTP` failure too. `reached` is false.
 */
export class UploadTransportError extends ApiError {
  override readonly reached = false
  override readonly write = true
}
