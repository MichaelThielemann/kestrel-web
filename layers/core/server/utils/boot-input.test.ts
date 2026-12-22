import { consoleLogger, silentLogger } from "@michaelthielemann/kestrel";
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
});
