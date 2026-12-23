import { failAt, type Nitro } from "./moment.ts";

export default (nitro: Nitro): void => failAt(nitro, "render:before", "early");
