import { failAt, type Nitro } from "../moment.ts";

export default (nitro: Nitro): void => {
  for (const moment of ["before", "route", "html", "response"]) failAt(nitro, `render:${moment}`, moment);
};
