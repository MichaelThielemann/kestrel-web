import type { GraphEdge } from './insights-graph'

/** The families of connection the graph can show: the contracts modules require, events, pipeline step order and triggers. */
export type GraphConnection = 'contracts' | 'events' | 'pipelines' | 'triggers'

export const ALL_CONNECTIONS: readonly GraphConnection[] = ['contracts', 'events', 'pipelines', 'triggers']

/** The stroke dash of every kind of edge, for the graph and for the switch that shows its family; `undefined` draws it solid. */
export const CONNECTION_DASHES: Record<GraphEdge['kind'], string | undefined> = {
  'contract': undefined,
  'contract-optional': '10 4',
  'event': '6 4',
  'pipeline': '4 2 2 2',
  'trigger': '2 3',
}
