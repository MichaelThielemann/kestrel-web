import { createError, type H3Event } from "h3";

interface Nitro {
  hooks: { hook(name: string, run: (...context: { event?: H3Event }[]) => void): void };
}

export default (nitro: Nitro): void => {
  for (const moment of ["before", "route", "html", "response"]) {
    nitro.hooks.hook(`render:${moment}`, (...context) => {
      if (context.at(-1)?.event?.path !== `/faulty-moment?at=${moment}`) return;
      throw createError({ statusCode: 503, statusMessage: "internal-feed closed", message: "http://127.0.0.1:65099/internal-feed?key=SECRETKEY", data: { url: "http://127.0.0.1:65099/internal-feed?key=SECRETKEY" } });
    });
  }
};
