import modules from "#kestrel/consumer-modules";
import config from "~~/kestrel.config";
import { getKestrel } from "../plugins/kestrel";
import { minPasswordLength, uploadLimits } from "../utils/limits";

export default defineEventHandler(async () => {
  const kestrel = await getKestrel();
  return {
    maxUploadBytes: uploadLimits(kestrel, modules, config.modules).maxUploadBytes,
    minPasswordLength: minPasswordLength(kestrel, modules, config.modules),
  };
});
