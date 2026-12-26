import type { Locator, Page, Request } from "@playwright/test";

/** A write request with a JSON body as it left the browser, with the status the server answered. */
export interface Write {
  path: string;
  body: unknown;
  status: number;
}

const WRITES = new Set(["POST", "PUT", "PATCH"]);
const ASKS_OR_TELLS_PRESENCE = /\/(?:presence|path-preview)$|^\/api\/admin\/redirects\/match$/;

/** Reads every write request of a page at the network, whatever form sends it. */
export class WriteTap {
  private readonly requests: Request[] = [];

  constructor(page: Page) {
    page.on("request", (request) => {
      if (WRITES.has(request.method()) && !ASKS_OR_TELLS_PRESENCE.test(new URL(request.url()).pathname)) this.requests.push(request);
    });
  }

  /** The first write `act` causes, or `undefined` when the form refuses it: an element of `refusal` shows, or no write starts within `waitMs`. */
  async next(act: () => Promise<void>, refusal?: Locator, waitMs = 3000): Promise<Write | undefined> {
    const before = this.requests.length;
    await act();
    for (const end = Date.now() + waitMs; this.requests.length === before && Date.now() < end; ) {
      if (refusal !== undefined && (await refusal.count()) > 0) return undefined;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    const request = this.requests[before];
    if (request === undefined) return undefined;
    const response = await request.response();
    const sent = request.postData();
    return { path: new URL(request.url()).pathname, body: sent === null ? undefined : JSON.parse(sent), status: response?.status() ?? 0 };
  }
}
