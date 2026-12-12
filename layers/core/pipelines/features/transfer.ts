import type { PresetStep } from "../../module-registry";
import { REQUIRE_RECENT_AUTH, type PresetContext } from "../base";
import type { FeatureModule } from "../index";
import { TRANSFER_MODULE, TRANSFER_SETTINGS_READ } from "../transfer";

const IMPORT: PresetStep[] = ["authn.requireUser", "authz.require:transfer.import"];
const EXPORT: PresetStep[] = ["authn.requireUser", "authz.require:transfer.export"];

export default function transfer(_context: PresetContext): FeatureModule {
  return {
    modules: [TRANSFER_MODULE],
    pipelines: {
      createTransferUpload: [...IMPORT, "transfer.createUpload"],
      uploadTransferPart: [...IMPORT, "transfer.uploadPart"],
      stageTransfer: [...IMPORT, "transfer.stage"],
      readTransferJob: [...IMPORT, "transfer.job"],
      checkTransferJob: [...IMPORT, "transfer.check"],
      confirmTransferJob: [...IMPORT, REQUIRE_RECENT_AUTH, "transfer.confirm"],
      cancelTransferJob: [...IMPORT, "transfer.cancel"],
      retryTransferJob: [...IMPORT, "transfer.retry"],
      readTransferReport: [...IMPORT, "transfer.report"],
      startTransferExport: [...EXPORT, "transfer.startExport"],
      readTransferExport: [...EXPORT, "transfer.job"],
      downloadTransferExport: [...EXPORT, "transfer.exportPart"],
      cancelTransferExport: [...EXPORT, "transfer.cancel"],
      advanceTransfers: ["transfer.advance"],
      sweepTransfers: ["transfer.sweep"],
      [TRANSFER_SETTINGS_READ]: ["authn.requireUser", "authz.require:settings.manage", "content.get:settings"],
    },
    patches: [],
  };
}
