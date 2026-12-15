import { defineScene } from '../../../src/model/defineScene'

/**
 * A cloud access key leaks into a public repository: abuse, detection from the audit trail,
 * paging, rotation through the vault and revocation of the old key, in that order.
 */
export default defineScene({
  id: 'secrets-leak-response',
  title: 'Secrets leak response',
  summary: 'An access key is pushed to a public repo: an attacker uses it, the SIEM alerts, the team rotates via Vault and revokes the old key.',
  tags: ['devsecops', 'incident', 'secrets'],
  nodes: {
    dev: { type: 'developer', at: [0, 0], label: 'Developer' },
    repo: { type: 'git-repo', at: [1.5, 0], label: 'Public repo', sublabel: 'acme/billing' },
    attacker: { type: 'attacker', at: [5.5, 0], label: 'Attacker', sublabel: 'key scanner bot' },
    app: { type: 'api', at: [0, 2], label: 'Billing service' },
    vault: { type: 'secrets-vault', at: [1.5, 2], label: 'Vault', sublabel: 'AWS engine' },
    cloud: { type: 'external-api', at: [3.5, 2], label: 'AWS API', sublabel: 'IAM, S3' },
    audit: { type: 'audit-log', at: [2.5, 4], label: 'CloudTrail' },
    siem: { type: 'siem', at: [4.5, 4], label: 'SIEM' },
    chat: { type: 'team-chat', at: [6, 4], label: '#sec-incident' },
    email: { type: 'email', at: [4.5, 5.5], label: 'On-call page' },
  },
  edges: {
    commit: { from: 'dev', to: 'repo', label: 'git push' },
    scrape: { from: 'repo', to: 'attacker', label: 'scrape' },
    abuse: { from: 'attacker', to: 'cloud', label: 'stolen key', bend: 'v' },
    lease: { from: 'vault', to: 'app', label: 'creds' },
    iam: { from: 'vault', to: 'cloud', label: 'IAM API' },
    events: { from: 'cloud', to: 'audit', label: 'mgmt events' },
    ship: { from: 'audit', to: 'siem', label: 'events' },
    notify: { from: 'siem', to: 'chat', label: 'post' },
    page: { from: 'siem', to: 'email', label: 'page' },
  },
  groups: {
    untrusted: { label: 'Untrusted', nodes: ['attacker'], tone: 'red', style: 'dashed' },
    platform: { label: 'Our platform', nodes: ['app', 'vault'], tone: 'blue' },
    aws: { label: 'AWS account', nodes: ['cloud', 'audit'], tone: 'orange' },
    secops: { label: 'Security operations', nodes: ['siem', 'chat', 'email'], tone: 'violet' },
  },
  steps: [
    {
      title: 'A key lands in git',
      short: 'Leak',
      body: [
        'A [[developer|dev]] commits `config.env` to the [[public repo|repo]]. It holds the billing service\'s AWS access key `AKIA…Q7XZ`.',
        'Deleting the file in the next commit does not help: the key stays in the history, and in every clone and fork.',
      ],
      show: ['dev', 'repo', 'commit'],
      sequence: [
        {
          path: ['dev', 'repo'], kind: 'git', label: 'add config.env',
          on: { arrive: { state: { repo: 'warn' }, tags: { repo: [{ text: 'AKIA…Q7XZ', tone: 'red' }] } } },
        },
      ],
      metrics: { pushed: '10:02' },
      callout: { kind: 'danger', text: 'Treat any secret pushed to a public repo as stolen. Bots watch the public event stream for key patterns and find new ones within minutes.' },
      focus: ['dev', 'repo'],
    },
    {
      title: 'An attacker uses it',
      short: 'Abuse',
      body: [
        'A scanner bot picks the key out of the push and the [[attacker|attacker]] tries it against the [[AWS API|cloud]].',
        'First `sts get-caller-identity` (whose key is this?), then `ListBuckets` and reads. The key was over-privileged, so the invoices bucket is readable.',
      ],
      show: ['attacker', 'cloud', 'scrape', 'abuse', 'aws', 'untrusted'],
      sequence: [
        { path: ['repo', 'attacker'], kind: 'data', label: 'AKIA…Q7XZ' },
        { path: ['attacker', 'cloud'], kind: 'attack', label: 'ListBuckets' },
        {
          path: ['attacker', 'cloud'], kind: 'attack', label: 'GetObject invoices/*',
          on: { arrive: { state: { cloud: 'warn' }, tags: { cloud: [{ text: 'abused key', tone: 'amber' }] } } },
        },
      ],
      metrics: { 'first abuse': '10:06' },
      callout: { kind: 'warn', text: 'Least privilege limits the blast radius: a key that can only write one queue is much less useful to an attacker than one with `s3:*`.' },
    },
    {
      title: 'The audit trail raises an alert',
      short: 'Detect',
      body: [
        'Management calls such as `ListBuckets` land in [[CloudTrail|audit]] by default, with the access key id, the source IP and the action.',
        'A [[SIEM|siem]] rule fires: this key has only ever been used from our NAT gateway, and now it lists buckets from an unknown hosting provider.',
      ],
      show: ['audit', 'siem', 'events', 'ship'],
      state: { siem: 'error' },
      flows: [{ path: ['cloud', 'audit', 'siem'], kind: 'log', rate: 1 }],
      metrics: { detected: '10:13' },
      callout: { kind: 'warn', text: 'Object reads like `GetObject` are S3 **data events**, which CloudTrail does not record unless you turn them on. Without them you can see that the key listed buckets, but not which invoices it read. Enable data events for sensitive buckets before you need them.' },
    },
    {
      title: 'Page the team',
      short: 'Page',
      body: [
        'The SIEM opens an incident, posts it to [[#sec-incident|chat]] and pages the on-call engineer by [[email and phone|email]].',
        'Containment comes first: the key must stop working, without taking the billing service down with it.',
      ],
      show: ['chat', 'email', 'notify', 'page', 'secops'],
      state: { siem: 'running' },
      flows: [
        { path: ['siem', 'chat'], kind: 'alert', rate: 0.5, label: 'incident #231' },
        { path: ['siem', 'email'], kind: 'email', rate: 0.5, label: 'page' },
      ],
      callout: { kind: 'tip', text: 'Link the runbook in the alert: what the key can access, who owns it, how to rotate it. At 3 a.m. nobody should have to search for it.' },
    },
    {
      title: 'Rotate through the vault',
      short: 'Rotate',
      body: [
        '[[Vault|vault]] creates a new IAM access key through its AWS secrets engine. The [[billing service|app]] (its Vault Agent) picks up the new key the next time it reads its credentials path: no redeploy, and no human ever sees the new key.',
        'Both keys are valid for a moment, so nothing breaks during the switch.',
      ],
      show: ['app', 'vault', 'lease', 'iam', 'platform'],
      state: { vault: 'running' },
      sequence: [
        { path: ['vault', 'cloud'], kind: 'secret', label: 'CreateAccessKey' },
        { path: ['cloud', 'vault'], kind: 'secret', label: 'new key' },
        {
          path: ['vault', 'app'], kind: 'secret', label: 're-read creds',
          on: { arrive: { state: { vault: 'done', app: 'ok' } } },
        },
      ],
      metrics: { rotated: '10:35' },
      callout: { kind: 'insight', text: 'Better still: **dynamic credentials**. Vault issues every lease its own short-lived key, so a leaked one expires on its own within the hour.' },
      focus: ['app', 'vault', 'cloud'],
    },
    {
      title: 'Revoke the old key',
      short: 'Revoke',
      body: [
        'Only now is the old key deactivated and deleted in IAM. The [[attacker|attacker]]\'s next call fails with `InvalidClientTokenId`.',
        'Then the investigation: read CloudTrail for everything this key did since it was pushed at 10:02, better over its whole life, since it may have leaked before. With S3 data events off you cannot tell which invoices were read, so assume all of them were: that decides whether this is a reportable breach.',
        'Finally, turn on push protection so the next secret is rejected at `git push`.',
      ],
      state: { cloud: 'ok', repo: 'locked', siem: 'done' },
      tags: { cloud: null, repo: [{ text: 'push protection on', tone: 'blue' }] },
      flows: [{ path: ['attacker', 'cloud'], kind: 'blocked', rate: 0.4, delay: 0.5 }],
      metrics: { revoked: '10:40' },
      callout: { kind: 'insight', text: 'Order matters: **rotate first, then revoke**. Revoking first would have cut off the billing service together with the attacker.' },
    },
  ],
})
