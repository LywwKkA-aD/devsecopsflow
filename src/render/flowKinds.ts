import type { FlowKind } from '../model/types'

export type PacketShape = 'dot' | 'square' | 'diamond' | 'ring' | 'envelope' | 'cross'
export interface FlowKindStyle { cssVar: string; shape: PacketShape; label: string }

/** Packet look per flow kind; colors live in theme.css as `--flow-<kind>`. */
export const FLOW_KINDS: Record<FlowKind, FlowKindStyle> = {
  req: { cssVar: '--flow-req', shape: 'dot', label: 'Request' },
  res: { cssVar: '--flow-res', shape: 'dot', label: 'Response' },
  data: { cssVar: '--flow-data', shape: 'square', label: 'Data' },
  ping: { cssVar: '--flow-ping', shape: 'ring', label: 'Ping / handshake' },
  event: { cssVar: '--flow-event', shape: 'diamond', label: 'Event' },
  secret: { cssVar: '--flow-secret', shape: 'diamond', label: 'Secret' },
  alert: { cssVar: '--flow-alert', shape: 'diamond', label: 'Alert' },
  attack: { cssVar: '--flow-attack', shape: 'cross', label: 'Attack' },
  blocked: { cssVar: '--flow-blocked', shape: 'cross', label: 'Blocked' },
  email: { cssVar: '--flow-email', shape: 'envelope', label: 'Email' },
  metric: { cssVar: '--flow-metric', shape: 'dot', label: 'Metric' },
  log: { cssVar: '--flow-log', shape: 'square', label: 'Log' },
  git: { cssVar: '--flow-git', shape: 'diamond', label: 'Git push' },
  image: { cssVar: '--flow-image', shape: 'square', label: 'Image' },
  deploy: { cssVar: '--flow-deploy', shape: 'square', label: 'Deploy' },
  approval: { cssVar: '--flow-approval', shape: 'ring', label: 'Approval' },
  token: { cssVar: '--flow-token', shape: 'diamond', label: 'Token' },
  query: { cssVar: '--flow-query', shape: 'dot', label: 'Query' },
  retry: { cssVar: '--flow-retry', shape: 'ring', label: 'Retry' },
}

/** Every NodeState, in declaration order (the validator's list, not a copy). */
export { NODE_STATE_VALUES as NODE_STATES } from '../model/validate'
