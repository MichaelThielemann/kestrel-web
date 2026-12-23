import { createError, type H3Event } from "h3";

export interface Nitro {
  hooks: { hook(name: string, run: (...context: { event?: H3Event }[]) => void): void };
}

export function failAt(nitro: Nitro, hook: string, moment: string): void {
  nitro.hooks.hook(hook, (...context) => {
    if (context.at(-1)?.event?.path !== `/faulty-moment?at=${moment}`) return;
    throw createError({ statusCode: 503, statusMessage: "internal-feed closed", message: "http://127.0.0.1:65099/internal-feed?key=SECRETKEY", data: { url: "http://127.0.0.1:65099/internal-feed?key=SECRETKEY" } });
  });
}
