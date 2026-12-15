import { defineScene } from '../../../src/model/defineScene'

// A small scene the editor tests change and restore. Keep it plain: the tests count on these ids.
export default defineScene({
  id: 'editor-sandbox',
  title: 'Editor sandbox',
  summary: 'A request goes through a gateway to a service and its database.',
  tags: ['test'],
  nodes: {
    user: { type: 'user', at: [0, 1], label: 'User' },
    gateway: { type: 'api-gateway', at: [2, 1], label: 'Gateway' },
    service: { type: 'api', at: [4, 1], label: 'Service' },
    db: { type: 'database', at: [6, 1], label: 'Orders DB' }, // the only stateful part
  },
  edges: {
    userGateway: { from: 'user', to: 'gateway', label: 'HTTPS' },
    gatewayService: { from: 'gateway', to: 'service' },
    serviceDb: { from: 'service', to: 'db', style: 'dashed' },
  },
  groups: {
    backend: { label: 'Backend', nodes: ['service', 'db'], tone: 'blue' },
  },
  steps: [
    {
      title: 'A user and a gateway',
      body: 'The [[user]] only ever talks to the [[gateway]].',
      show: ['user', 'gateway', 'userGateway'],
    },
    {
      title: 'The backend',
      show: ['service', 'db', 'gatewayService', 'serviceDb', 'backend'],
      state: { service: 'ok' },
      flows: [{ path: ['user', 'gateway', 'service'], label: 'GET /orders' }],
    },
    {
      title: 'The query',
      sequence: [
        { id: 'ask', path: ['service', 'db'], kind: 'query' },
        { path: ['db', 'service'], kind: 'res', on: { arrive: { state: { service: 'done' } } } },
      ],
      metrics: { 'p95 latency': '120 ms' },
    },
  ],
})
