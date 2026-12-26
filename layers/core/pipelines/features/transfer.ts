import type { PresetStep } from "../../module-registry";
import { REQUIRE_RECENT_AUTH, type PresetContext } from "../base";
import type { FeatureModule } from "../index";
import { TRANSFER_CANCELLED_EVENT, TRANSFER_CONFIRMED_EVENT, TRANSFER_MODULE, TRANSFER_SETTINGS_READ, TRANSFER_STARTED_EVENT } from "../transfer";

const IMPORT: PresetStep[] = ["authn.requireUser", "authz.require:transfer.import"];
const EXPORT: PresetStep[] = ["authn.requireUser", "authz.require:transfer.export"];

export default function transfer(_context: PresetContext): FeatureModule {
  return {
    modules: [TRANSFER_MODULE],
    pipelines: {
      createTransferUpload: [...IMPORT, "transfer.createUpload", `events.emit:${TRANSFER_STARTED_EVENT}`],
      uploadTransferPart: [...IMPORT, "transfer.uploadPart"],
      stageTransfer: [...IMPORT, "transfer.stage"],
      readTransferJob: [...IMPORT, "transfer.readJob:import"],
      readRunningTransferJobs: [...IMPORT, "transfer.readRunning:import"],
      checkTransferJob: [...IMPORT, "transfer.check"],
      confirmTransferJob: [...IMPORT, REQUIRE_RECENT_AUTH, "transfer.confirm", `events.emit:${TRANSFER_CONFIRMED_EVENT}`],
      cancelTransferJob: [...IMPORT, "transfer.cancelJob:import", `events.emit:${TRANSFER_CANCELLED_EVENT}`],
      retryTransferJob: [...IMPORT, "transfer.retry"],
      readTransferReport: [...IMPORT, "transfer.readReport:import"],
      startTransferExport: [...EXPORT, "transfer.startExport", `events.emit:${TRANSFER_STARTED_EVENT}`],
      describeTransferExport: [...EXPORT, "transfer.describeExport"],
      readTransferExport: [...EXPORT, "transfer.readJob:export"],
      readRunningTransferExports: [...EXPORT, "transfer.readRunning:export"],
      downloadTransferExport: [...EXPORT, "transfer.exportPart"],
      cancelTransferExport: [...EXPORT, "transfer.cancelJob:export", `events.emit:${TRANSFER_CANCELLED_EVENT}`],
      readTransferExportReport: [...EXPORT, "transfer.readReport:export"],
      advanceTransfers: ["transfer.advance"],
      sweepTransfers: ["transfer.sweep"],
      [TRANSFER_SETTINGS_READ]: ["authn.requireUser", "authz.require:settings.manage", "content.get:settings"],
    },
    patches: [],
  };
}
