// An error with an HTTP status, whose message is safe to show to the person who caused it.
export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
