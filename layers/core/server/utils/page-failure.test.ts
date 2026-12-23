import { createServer, type Server } from "node:http";
import { createApp, createError, eventHandler, toNodeListener } from "h3";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RenderReporter } from "../../app/utils/render-report";
import { reportPageFailure } from "./page-failure";

describe("a page render that ends in an error", () => {
  let server: Server | undefined;
  const log = vi.fn();

  afterEach(() => {
    server?.close();
    log.mockClear();
  });

  async function answer(error: Error, onProblem?: RenderReporter): Promise<number> {
    const app = createApp({ onError: (failure, event) => reportPageFailure(failure, event, log) });
    app.use(eventHandler(() => { throw error; }));
    const listener = toNodeListener(app);
    server = createServer((request, response) => {
      if (onProblem !== undefined) Reflect.set(request, "__unenv__", { onProblem });
      void listener(request, response);
    });
    await new Promise<void>((done) => server?.listen(0, "127.0.0.1", done));
    const address = server.address();
    return (await fetch(`http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}/team`)).status;
  }

  it.each<[string, Error, string, "source"?]>([
    ["an error the page did not expect", new TypeError("nav is undefined"), "nav is undefined"],
    ["an error thrown as 503", createError({ statusCode: 503, message: "the feed is closed" }), "the feed is closed", "source"],
    ["an error with a status and no word", createError({ statusCode: 503 }), "answered 503", "source"],
  ])("names %s to the target that asked for the page and in the server log", async (_name, error, message, cause) => {
    const report = vi.fn();
    expect(await answer(error, report)).toBeGreaterThanOrEqual(500);
    expect(report.mock.calls).toEqual([[{ kind: "page", type: "", message, ...(cause === undefined ? {} : { cause }) }]]);
    expect(log.mock.calls).toEqual([[`kestrel: /team failed to render outside its blocks: ${message}`]]);
  });

  it("says nothing about a page that is not there, and nothing for a visitor", async () => {
    const report = vi.fn();
    expect(await answer(createError({ statusCode: 404, message: "Page not found" }), report)).toBe(404);
    server?.close();
    await answer(new Error("boom"));
    expect(report).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
});
