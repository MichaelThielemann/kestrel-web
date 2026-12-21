import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { InputEndedError, createIo } from "./src/io.mjs";

function terminal() {
  const input = Object.assign(new PassThrough(), { isTTY: true });
  const chunks: string[] = [];
  const output = new Writable({
    write(chunk: Buffer | string, _encoding, done) {
      chunks.push(chunk.toString());
      done();
    },
  });
  return { input, output, text: () => chunks.join("") };
}

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("createIo on a terminal", () => {
  it("echoes the characters of an ordinary answer", async () => {
    const { input, output, text } = terminal();
    const io = createIo(input, output);
    const pending = io.ask("Package name", "demo");
    await tick();
    input.write("visible-answer\r");
    expect(await pending).toBe("visible-answer");
    expect(text()).toContain("visible-answer");
    io.close();
  });

  it("keeps the characters of a secret out of the output", async () => {
    const { input, output, text } = terminal();
    const io = createIo(input, output);
    const pending = io.secret("Admin password");
    await tick();
    input.write("hunter2-hunter2\r");
    expect(await pending).toBe("hunter2-hunter2");
    expect(text()).toContain("Admin password: ");
    expect(text()).not.toContain("hunter2");
    io.close();
  });

  it("echoes again after a secret", async () => {
    const { input, output, text } = terminal();
    const io = createIo(input, output);
    const secret = io.secret("Admin password");
    await tick();
    input.write("hidden-secret\r");
    await secret;
    const pending = io.ask("Admin username", "admin");
    await tick();
    input.write("shown-name\r");
    await pending;
    expect(text()).toContain("shown-name");
    expect(text()).not.toContain("hidden-secret");
    io.close();
  });
});

describe("createIo when the input ends", () => {
  it("rejects a question with a message that names --yes", async () => {
    const input = new PassThrough();
    const io = createIo(input, new PassThrough());
    const pending = io.ask("Package name", "demo");
    input.end();
    await expect(pending).rejects.toBeInstanceOf(InputEndedError);
    await expect(pending).rejects.toThrow("--yes");
  });

  it("rejects a secret the same way", async () => {
    const input = new PassThrough();
    const io = createIo(input, new PassThrough());
    const pending = io.secret("Admin password");
    input.end();
    await expect(pending).rejects.toBeInstanceOf(InputEndedError);
  });
});

describe("create-kestrel without a usable stdin", () => {
  it("ends with exit code 1 and a message instead of an unsettled await", () => {
    const parent = mkdtempSync(join(tmpdir(), "kestrel-create-"));
    try {
      const result = spawnSync(process.execPath, [join(import.meta.dirname, "index.mjs"), join(parent, "site")], {
        input: "",
        encoding: "utf8",
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("--yes");
      expect(result.stderr).not.toContain("unsettled");
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });
});
