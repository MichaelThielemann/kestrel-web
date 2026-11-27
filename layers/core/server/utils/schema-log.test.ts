import { describe, expect, it, vi } from "vitest";
import { logSchemaRequest, SCHEMA_PIPELINE, schemaLogLine } from "./schema-log";

describe("schemaLogLine", () => {
  it("records the request of GET /admin/schema as the http line of the API adapter does", () => {
    const line = schemaLogLine({ runId: "run-1", requestId: "req-1", method: "GET", path: "/api/admin/schema", status: 200, begin: performance.now() - 5, ip: "10.0.0.7" });
    expect(line).toMatchObject({ runId: "run-1", requestId: "req-1", method: "GET", path: "/api/admin/schema", pipeline: SCHEMA_PIPELINE, status: 200, ip: "10.0.0.7" });
    expect(line.ms).toBeGreaterThanOrEqual(5);
  });

  it("leaves out what the request did not have and cuts a long reason", () => {
    const line = schemaLogLine({ runId: undefined, method: "GET", path: "/api/admin/schema", status: 503, begin: performance.now(), reason: "x".repeat(300) });
    expect(line).not.toHaveProperty("requestId");
    expect(line).not.toHaveProperty("ip");
    expect(String(line.reason)).toHaveLength(201);
  });
});

describe("logSchemaRequest", () => {
  it("writes the line to the logger as an http entry", () => {
    const info = vi.fn();
    logSchemaRequest({ info }, { runId: "run-2", method: "GET", path: "/api/admin/schema", status: 401, begin: performance.now() });
    expect(info).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalledWith("http", expect.objectContaining({ runId: "run-2", pipeline: "adminSchemaModel", status: 401 }));
  });
});
