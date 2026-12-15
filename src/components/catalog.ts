export type Category =
  | 'generic' | 'clients' | 'network' | 'compute' | 'data' | 'ai' | 'cicd' | 'security' | 'observability' | 'messaging'

export interface ComponentInfo {
  /** What the component stands for in a diagram: one line, shown in the palette and in docs/components.md. */
  summary: string
  /** Values of `NodeDef.variant` the component draws differently, with what each one means. */
  variants?: Record<string, string>
}

/**
 * Every component type by category, with its meaning. This is the list scene authors pick from:
 * `REQUIRED_TYPES`, the editor palette, the gallery and docs/components.md all derive from it.
 * The drawing itself is registered in the category file (`registerComponent`).
 */
export const CATALOG: Record<Category, Record<string, ComponentInfo>> = {
  generic: {
    box: { summary: 'Plain rounded box for anything without a dedicated component.' },
    note: { summary: 'Sticky note: a remark or rule that belongs to the picture.' },
    text: { summary: 'Free text annotation; the label is the content, the shape is only an underline.' },
    actor: { summary: 'A person in a role that is not a user or a developer (operator, auditor, manager).' },
    decision: { summary: 'Decision diamond: a yes/no or routing point in a process.' },
    timer: { summary: 'Timer or schedule that starts something (delay, timeout, maintenance window).' },
  },
  clients: {
    user: { summary: 'One end user.' },
    users: { summary: 'A crowd of end users (traffic, customers).' },
    browser: { summary: 'Web browser window as the client.' },
    mobile: { summary: 'Phone or mobile app as the client.' },
    laptop: { summary: 'Laptop or workstation as the client.' },
    iot: { summary: 'IoT or embedded device.' },
  },
  network: {
    internet: { summary: 'The public internet as a cloud.' },
    dns: { summary: 'DNS: name resolution, zones, records.' },
    cdn: { summary: 'CDN or edge cache in front of an origin.' },
    'load-balancer': { summary: 'Load balancer spreading traffic over several backends.' },
    'api-gateway': { summary: 'API gateway: routing, auth and limits for APIs.' },
    firewall: { summary: 'Network firewall: allow or drop by address and port.' },
    waf: { summary: 'Web application firewall: filters HTTP attacks.' },
    router: { summary: 'Router or switch: plain packet forwarding between networks.' },
    vpn: { summary: 'VPN tunnel or VPN gateway.' },
    proxy: { summary: 'Forward or reverse proxy.' },
    'ingress-controller': { summary: 'Kubernetes ingress controller: HTTP entry into a cluster.' },
    'mesh-vpn': { summary: 'Mesh VPN: peers connected to each other directly (WireGuard-style overlay).' },
  },
  compute: {
    server: { summary: 'Physical or generic server.' },
    vm: { summary: 'Virtual machine.' },
    container: { summary: 'A single container.' },
    pod: { summary: 'Kubernetes pod. Use `stack` for replicas.' },
    'k8s-node': { summary: 'Kubernetes node (worker or single-node cluster).' },
    'k8s-control-plane': { summary: 'Kubernetes control plane (API server, scheduler, etcd).' },
    'k8s-operator': { summary: 'Kubernetes operator or controller reconciling resources.' },
    function: { summary: 'Serverless function.' },
    worker: { summary: 'Background worker consuming jobs or messages.' },
    cron: { summary: 'Scheduled job definition (cron, CronJob).' },
    job: { summary: 'One-off batch job or a single run.' },
    'web-app': { summary: 'Web application (frontend or server-rendered site).' },
    api: { summary: 'Backend API service.' },
    hypervisor: { summary: 'Hypervisor or virtualization host carrying VMs.' },
    gpu: { summary: 'GPU or accelerator node.' },
  },
  data: {
    database: {
      summary: 'Database (relational by default).',
      variants: { columnar: 'column store', kv: 'key-value store' },
    },
    replica: { summary: 'Read replica or standby of a database.' },
    cache: { summary: 'In-memory cache.' },
    queue: { summary: 'Message queue: each message goes to one consumer.' },
    topic: { summary: 'Pub/sub topic or event stream: every subscriber gets each message.' },
    bucket: { summary: 'Object storage bucket.' },
    'search-index': { summary: 'Search or log index (full-text engine).' },
    warehouse: { summary: 'Data warehouse for analytics.' },
    file: { summary: 'A file or document.' },
    'baas-platform': { summary: 'Backend-as-a-service platform (database, auth and storage in one product).' },
    'semantic-layer': { summary: 'Semantic or metrics layer between the warehouse and BI tools.' },
    'etl-connector': { summary: 'ETL/ELT connector that copies data from a source to a destination.' },
    'data-transform': { summary: 'Data transformation step (SQL models, dbt-style).' },
    'workflow-engine': { summary: 'Workflow or DAG orchestrator.' },
    disk: { summary: 'Disk or volume.', variants: { raid: 'two drives: RAID or a mirrored volume' } },
    backup: { summary: 'Backup copy or backup storage.' },
    'config-file': { summary: 'Configuration file (YAML, env, manifest).' },
    'vector-store': { summary: 'Vector database for embeddings.' },
  },
  ai: {
    llm: { summary: 'Large language model.' },
    'llm-gateway': { summary: 'Gateway or router in front of LLM providers (keys, limits, logging).' },
    'ai-agent': { summary: 'AI agent that plans and calls tools.' },
    'mcp-server': { summary: 'MCP server: a tool provider plugged into a model or agent.' },
  },
  cicd: {
    'git-repo': { summary: 'Git repository.' },
    'pull-request': { summary: 'Pull or merge request.' },
    'ci-pipeline': { summary: 'CI/CD pipeline as a whole.' },
    runner: { summary: 'CI runner or build agent that executes pipeline jobs.' },
    'build-artifact': { summary: 'Build output: package, binary, archive.' },
    'container-registry': { summary: 'Container image registry.' },
    'gitops-controller': { summary: 'GitOps controller syncing a cluster from git (Argo CD, Flux).' },
    'image-builder': { summary: 'Container image build step.' },
    'test-suite': { summary: 'Automated tests.' },
    cli: { summary: 'Command-line tool: one command being run.' },
    terminal: { summary: 'Terminal session or shell on a machine.' },
    sast: { summary: 'Static code analysis (SAST).' },
    dast: { summary: 'Dynamic scan of a running application (DAST).' },
    sca: { summary: 'Dependency and vulnerability scan (SCA).' },
    sbom: { summary: 'Software bill of materials, or the service that stores them.' },
    signer: { summary: 'Artifact or image signing.' },
    developer: { summary: 'A developer or engineer at work.' },
    ansible: { summary: 'Configuration management run: a playbook applied to machines.' },
  },
  security: {
    'secrets-vault': { summary: 'Secrets manager or vault.' },
    'policy-engine': { summary: 'Policy engine or admission control (OPA, Kyverno).' },
    'identity-provider': { summary: 'Identity provider: SSO, OIDC, SAML.' },
    certificate: { summary: 'TLS certificate.' },
    key: { summary: 'Cryptographic key, API key or credential.' },
    attacker: { summary: 'Attacker or threat actor.' },
    'approval-gate': {
      summary: 'Manual approval gate in a process.',
      variants: { rejected: 'the approval was refused (red mark instead of green)' },
    },
    'budget-meter': { summary: 'Budget or quota meter (cost, error budget).' },
    'rate-limiter': { summary: 'Rate limiter or throttle.' },
    lock: { summary: 'Lock: encryption at rest or a restricted resource.' },
    mfa: { summary: 'Multi-factor authentication step.' },
    'audit-log': { summary: 'Audit trail of who did what.' },
    'runtime-sensor': { summary: 'Runtime security sensor or agent (eBPF, EDR).' },
    'ssh-gate': { summary: 'SSH bastion or jump host.' },
  },
  observability: {
    monitoring: { summary: 'Metrics collection and monitoring system.' },
    logs: { summary: 'Log storage or a log stream.' },
    siem: { summary: 'SIEM: security event correlation and detection.' },
    alert: { summary: 'An alert or the alerting system.' },
    'health-probe': { summary: 'Health check or readiness/liveness probe.' },
    'log-collector': { summary: 'Log shipper or collector agent.' },
    'metrics-dashboard': { summary: 'Dashboard with charts.' },
    'web-analytics': { summary: 'Web or product analytics.' },
    'error-tracker': { summary: 'Error tracking: exceptions and stack traces.' },
    'uptime-monitor': { summary: 'External uptime monitoring that checks on a schedule.' },
  },
  messaging: {
    'mail-server': { summary: 'Mail server or SMTP relay.' },
    email: { summary: 'One email message.' },
    'team-chat': { summary: 'Team chat channel or notification target.' },
    webhook: { summary: 'Webhook endpoint or an outgoing webhook call.' },
    'external-api': { summary: 'Third-party API or SaaS outside your system.' },
    'payment-provider': { summary: 'Payment service provider.' },
  },
}

/** Catalog entry of a type, or undefined for a type that is not in the catalog. */
export function componentInfo(type: string): (ComponentInfo & { category: Category }) | undefined {
  for (const [category, types] of Object.entries(CATALOG) as [Category, Record<string, ComponentInfo>][]) {
    if (Object.hasOwn(types, type)) return { ...types[type], category }
  }
  return undefined
}

/** Variant names a component type declares (empty for none and for unknown types). */
export const variantsOf = (type: string): string[] => Object.keys(componentInfo(type)?.variants ?? {})
