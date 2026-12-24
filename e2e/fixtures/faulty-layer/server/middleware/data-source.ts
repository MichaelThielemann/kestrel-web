import { existsSync, readFileSync } from "node:fs";
import { createError, defineEventHandler } from "h3";

export default defineEventHandler((event) => {
  const down = process.env.KESTREL_E2E_DATA_FAULT_FILE ?? "";
  if (!event.path.startsWith("/_data/") || !existsSync(down)) return;
  throw createError({ statusCode: Number(readFileSync(down, "utf8")), statusMessage: "data closed", message: "http://127.0.0.1:65099/data?key=SECRETKEY" });
});
