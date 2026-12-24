import { existsSync } from "node:fs";
import { createError, defineEventHandler } from "h3";

export default defineEventHandler((event) => {
  if (!event.path.startsWith("/_data/") || !existsSync(process.env.KESTREL_E2E_DATA_FAULT_FILE ?? "")) return;
  throw createError({ statusCode: 503, statusMessage: "data closed", message: "http://127.0.0.1:65099/data?key=SECRETKEY" });
});
