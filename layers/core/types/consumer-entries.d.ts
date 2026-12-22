declare module "#kestrel/consumer-pipelines" {
  export const pipelines: readonly import("@michaelthielemann/kestrel/definePipeline").PipelineDefinition[];
}

declare module "#kestrel/consumer-modules" {
  const modules: Readonly<Record<string, import("@michaelthielemann/kestrel/defineModule").ModuleDefinition>>;
  export default modules;
}

declare module "#kestrel/consumer-logger" {
  const logger: import("@michaelthielemann/kestrel").Logger;
  export default logger;
}
