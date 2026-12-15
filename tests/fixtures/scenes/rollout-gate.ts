import { defineScene } from '../../../src/model/defineScene'

/** Test fixture for `on.arrive`: four arrivals in one step change the new pod in turn. */
export default defineScene({
  id: 'rollout-gate',
  title: 'Rollout behind a readiness gate',
  summary: 'Fixture: a new pod pulls its image and waits for the readiness probe.',
  tags: ['fixture'],
  nodes: {
    registry: { type: 'container-registry', at: [0, 0], label: 'Registry' },
    rsOld: { type: 'pod', at: [2, 1.5], label: 'old: 1 pod', sublabel: 'ReplicaSet' },
    rsNew: { type: 'pod', at: [2, 0], label: 'new: 0 pods', sublabel: 'ReplicaSet' },
    probe: { type: 'health-probe', at: [4, 0], label: 'Readiness probe' },
  },
  edges: {
    pull: { from: 'registry', to: 'rsNew', label: 'pull' },
    ready: { from: 'rsNew', to: 'probe', label: 'GET /ready' },
  },
  steps: [
    {
      title: 'The old pod serves traffic',
      show: ['registry', 'rsOld'],
      state: { rsOld: 'ok' },
    },
    {
      title: 'New pods wait behind a readiness gate',
      show: '*',
      state: { rsNew: 'queued' },
      sequence: [
        {
          path: ['registry', 'rsNew'],
          kind: 'image',
          label: 'image → vX.Y.Z',
          on: { arrive: { state: { rsNew: 'running' }, labels: { rsNew: 'new: 1 pod' } } },
        },
        { path: ['probe', 'rsNew'], kind: 'ping', label: 'GET /ready' },
        { path: ['rsNew', 'probe'], kind: 'res', label: '503: starting' },
        {
          path: ['rsNew', 'probe'],
          kind: 'res',
          label: '200: ready',
          on: { arrive: { state: { rsNew: 'done' }, labels: { rsNew: 'new: 1 pod ready' } } },
        },
      ],
    },
  ],
})
