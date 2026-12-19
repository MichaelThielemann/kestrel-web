/** The families of connection the graph can show: the contracts modules require, events, pipeline step order and triggers. */
export type GraphConnection = 'contracts' | 'events' | 'pipelines' | 'triggers'

export const ALL_CONNECTIONS: readonly GraphConnection[] = ['contracts', 'events', 'pipelines', 'triggers']
