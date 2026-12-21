import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

export class InputEndedError extends Error {
  constructor() {
    super("no answer: the input ended; pass --yes to take the defaults");
  }
}

export function createIo(input, output) {
  const terminal = input.isTTY === true;
  let muted = false;

  const echo = new Writable({
    write(chunk, _encoding, done) {
      if (!muted) output.write(chunk);
      done();
    },
  });

  Object.defineProperties(echo, {
    columns: { get: () => output.columns },
    rows: { get: () => output.rows },
    isTTY: { get: () => output.isTTY === true },
  });
  const forwardResize = () => echo.emit("resize");
  output.on?.("resize", forwardResize);

  const rl = createInterface({ input, output: echo, terminal });
  const ended = new Promise((_, reject) => {
    rl.once("close", () => reject(new InputEndedError()));
  });
  ended.catch(() => {});

  const question = (text) => Promise.race([rl.question(text), ended]);

  return {
    async ask(prompt, fallback) {
      const suffix = fallback === undefined || fallback === "" ? "" : ` [${fallback}]`;
      return (await question(`${prompt}${suffix}: `)).trim();
    },
    async secret(prompt) {
      output.write(`${prompt}: `);
      muted = true;
      try {
        return await question("");
      } finally {
        muted = false;
        output.write("\n");
      }
    },
    write(text) {
      output.write(`${text}\n`);
    },
    close() {
      output.off?.("resize", forwardResize);
      rl.close();
    },
  };
}
