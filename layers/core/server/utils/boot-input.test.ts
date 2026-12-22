import { consoleLogger, silentLogger, type Logger } from "@michaelthielemann/kestrel";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { describe, expect, it } from "vitest";
import { layerBootInput } from "./boot-input";

const source = { config: { modules: [] }, modules: {}, pipelines: [], bundledSchemas: { mode: "none" as const, schemas: {} } };

describe("layerBootInput logger", () => {
  it("writes to the console when the project names no logger", () => {
    expect(layerBootInput(source).logger).toBe(consoleLogger);
  });

  it("hands the logger of the project on to the boot", () => {
    expect(layerBootInput({ ...source, logger: silentLogger }).logger).toBe(silentLogger);
  });

  it("refuses a default export of kestrel.logger.ts that is no Logger, naming the file", () => {
    const notLogger = { info: () => undefined };
    expect(() => layerBootInput({ ...source, logger: boundaryCast<Logger>(notLogger, "host") })).toThrow(/kestrel\.logger\.ts.*step, error/);
    expect(() => layerBootInput({ ...source, logger: boundaryCast<Logger>(42, "host") })).toThrow(/kestrel\.logger\.ts/);
  });
});
