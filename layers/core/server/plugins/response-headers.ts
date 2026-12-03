export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook("request", (event) => {
    setResponseHeader(event, "x-content-type-options", "nosniff");
  });
  nitro.hooks.hook("render:response", (response) => {
    if (response.headers) delete response.headers["x-powered-by"];
  });
  nitro.hooks.hook("beforeResponse", (event) => {
    removeResponseHeader(event, "x-powered-by");
  });
});
