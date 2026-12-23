import { fileURLToPath } from "node:url";

export default { nitro: { plugins: [fileURLToPath(new URL("./server/early.ts", import.meta.url))] } };
