# Components

<!-- Generated from src/components/catalog.ts by `npm run scene -- components`. Do not edit by hand. -->

Every value of `NodeDef.type`, by category. `#/gallery` in the running app shows how each one is drawn.
To add a component or a variant see [extending.md](extending.md).

## generic (7)

| Type | Stands for | Variants |
| --- | --- | --- |
| `box` | Plain rounded box for anything without a dedicated component. |  |
| `note` | Sticky note: a remark or rule that belongs to the picture. |  |
| `text` | Free text annotation; the label is the content, the shape is only an underline. |  |
| `actor` | A person in a role that is not a user or a developer (operator, auditor, manager). |  |
| `decision` | Decision diamond: a yes/no or routing point in a process. |  |
| `timer` | Timer or schedule that starts something (delay, timeout, maintenance window). |  |
| `checklist` | Checklist: a runbook or a list of requirements to tick off. |  |

## clients (6)

| Type | Stands for | Variants |
| --- | --- | --- |
| `user` | One end user. |  |
| `users` | A crowd of end users (traffic, customers). |  |
| `browser` | Web browser window as the client. |  |
| `mobile` | Phone or mobile app as the client. |  |
| `laptop` | Laptop or workstation as the client. |  |
| `iot` | IoT or embedded device. |  |

## network (15)

| Type | Stands for | Variants |
| --- | --- | --- |
| `internet` | The public internet as a cloud. |  |
| `dns` | DNS: name resolution, zones, records. |  |
| `cdn` | CDN or edge cache in front of an origin. |  |
| `load-balancer` | Load balancer spreading traffic over several backends. |  |
| `api-gateway` | API gateway: routing, auth and limits for APIs. |  |
| `firewall` | Network firewall: allow or drop by address and port. |  |
| `waf` | Web application firewall: filters HTTP attacks. |  |
| `router` | Router or switch: plain packet forwarding between networks. |  |
| `vpn` | VPN tunnel or VPN gateway. |  |
| `proxy` | Forward or reverse proxy. |  |
| `ingress-controller` | Kubernetes ingress controller: HTTP entry into a cluster. |  |
| `mesh-vpn` | Mesh VPN: peers connected to each other directly (WireGuard-style overlay). |  |
| `nat-gateway` | NAT gateway: private addresses reach the outside through one public address. |  |
| `service-mesh` | Service mesh: sidecar proxies that carry the traffic between services. |  |
| `circuit-breaker` | Circuit breaker: stops calls to a failing service until it recovers. |  |

## compute (17)

| Type | Stands for | Variants |
| --- | --- | --- |
| `server` | Physical or generic server. |  |
| `vm` | Virtual machine. |  |
| `container` | A single container. |  |
| `pod` | Kubernetes pod. Use `stack` for replicas. |  |
| `k8s-node` | Kubernetes node (worker or single-node cluster). |  |
| `k8s-control-plane` | Kubernetes control plane (API server, scheduler, etcd). |  |
| `k8s-operator` | Kubernetes operator or controller reconciling resources. |  |
| `function` | Serverless function. |  |
| `worker` | Background worker consuming jobs or messages. |  |
| `cron` | Scheduled job definition (cron, CronJob). |  |
| `job` | One-off batch job or a single run. |  |
| `web-app` | Web application (frontend or server-rendered site). |  |
| `api` | Backend API service. |  |
| `hypervisor` | Hypervisor or virtualization host carrying VMs. |  |
| `gpu` | GPU or accelerator node. |  |
| `autoscaler` | Autoscaler: adds or removes instances with the load (HPA, scaling group). |  |
| `daemon` | Long-running system service on a host (systemd unit, agent). |  |

## data (20)

| Type | Stands for | Variants |
| --- | --- | --- |
| `database` | Database (relational by default). | `columnar`: column store; `kv`: key-value store |
| `replica` | Read replica or standby of a database. |  |
| `cache` | In-memory cache. |  |
| `queue` | Message queue: each message goes to one consumer. |  |
| `topic` | Pub/sub topic or event stream: every subscriber gets each message. |  |
| `bucket` | Object storage bucket. |  |
| `search-index` | Search or log index (full-text engine). |  |
| `warehouse` | Data warehouse for analytics. |  |
| `file` | A file or document. |  |
| `baas-platform` | Backend-as-a-service platform (database, auth and storage in one product). |  |
| `semantic-layer` | Semantic or metrics layer between the warehouse and BI tools. |  |
| `etl-connector` | ETL/ELT connector that copies data from a source to a destination. |  |
| `data-transform` | Data transformation step (SQL models, dbt-style). |  |
| `workflow-engine` | Workflow or DAG orchestrator. |  |
| `disk` | Disk or volume. | `raid`: two drives: RAID or a mirrored volume |
| `backup` | Backup copy or backup storage. |  |
| `config-file` | Configuration file (YAML, env, manifest). |  |
| `vector-store` | Vector database for embeddings. |  |
| `snapshot` | Point-in-time snapshot of a disk or a database. |  |
| `schema-migration` | Schema migration: a versioned change to the structure of a database. |  |

## ai (8)

| Type | Stands for | Variants |
| --- | --- | --- |
| `llm` | Large language model. |  |
| `llm-gateway` | Gateway or router in front of LLM providers (keys, limits, logging). |  |
| `ai-agent` | AI agent that plans and calls tools. |  |
| `mcp-server` | MCP server: a tool provider plugged into a model or agent. |  |
| `embedding-model` | Embedding model: turns text into vectors. |  |
| `guardrail` | Guardrail: checks what goes into a model or comes out of it. |  |
| `prompt` | Prompt or system instructions given to a model. |  |
| `knowledge-base` | Documents a model looks things up in (RAG sources). |  |

## cicd (23)

| Type | Stands for | Variants |
| --- | --- | --- |
| `git-repo` | Git repository. |  |
| `pull-request` | Pull or merge request. |  |
| `ci-pipeline` | CI/CD pipeline as a whole. |  |
| `runner` | CI runner or build agent that executes pipeline jobs. |  |
| `build-artifact` | Build output: package, binary, archive. |  |
| `container-registry` | Container image registry. |  |
| `gitops-controller` | GitOps controller syncing a cluster from git (Argo CD, Flux). |  |
| `image-builder` | Container image build step. |  |
| `test-suite` | Automated tests. |  |
| `cli` | Command-line tool: one command being run. |  |
| `terminal` | Terminal session or shell on a machine. |  |
| `sast` | Static code analysis (SAST). |  |
| `dast` | Dynamic scan of a running application (DAST). |  |
| `sca` | Dependency and vulnerability scan (SCA). |  |
| `sbom` | Software bill of materials, or the service that stores them. |  |
| `signer` | Artifact or image signing. |  |
| `developer` | A developer or engineer at work. |  |
| `ansible` | Configuration management run: a playbook applied to machines. |  |
| `iac` | Infrastructure as code: plans that create infrastructure (Terraform, Pulumi). |  |
| `helm-chart` | Helm chart or another packaged set of Kubernetes manifests. |  |
| `feature-flag` | Feature flag: turns a feature on or off without a deploy. |  |
| `secret-scanner` | Secret scanning: finds credentials committed to code. |  |
| `release` | A release: a tagged version ready to ship. |  |

## security (19)

| Type | Stands for | Variants |
| --- | --- | --- |
| `secrets-vault` | Secrets manager or vault. |  |
| `policy-engine` | Policy engine or admission control (OPA, Kyverno). |  |
| `identity-provider` | Identity provider: SSO, OIDC, SAML. |  |
| `certificate` | TLS certificate. |  |
| `key` | Cryptographic key, API key or credential. |  |
| `attacker` | Attacker or threat actor. |  |
| `approval-gate` | Manual approval gate in a process. | `rejected`: the approval was refused (red mark instead of green) |
| `budget-meter` | Budget or quota meter (cost, error budget). |  |
| `rate-limiter` | Rate limiter or throttle. |  |
| `lock` | Lock: encryption at rest or a restricted resource. |  |
| `mfa` | Multi-factor authentication step. |  |
| `audit-log` | Audit trail of who did what. |  |
| `runtime-sensor` | Runtime security sensor or agent (eBPF, EDR). |  |
| `ssh-gate` | SSH bastion or jump host. |  |
| `token` | Short-lived token: JWT, session or access token. |  |
| `vulnerability` | A known vulnerability or finding (CVE). |  |
| `role` | Role with its permissions (RBAC, IAM role). |  |
| `hsm` | HSM or KMS: keys that never leave the hardware. |  |
| `sandbox` | Sandbox: an isolated place to run untrusted code. |  |

## observability (14)

| Type | Stands for | Variants |
| --- | --- | --- |
| `monitoring` | Metrics collection and monitoring system. |  |
| `logs` | Log storage or a log stream. |  |
| `siem` | SIEM: security event correlation and detection. |  |
| `alert` | An alert or the alerting system. |  |
| `health-probe` | Health check or readiness/liveness probe. |  |
| `log-collector` | Log shipper or collector agent. |  |
| `metrics-dashboard` | Dashboard with charts. |  |
| `web-analytics` | Web or product analytics. |  |
| `error-tracker` | Error tracking: exceptions and stack traces. |  |
| `uptime-monitor` | External uptime monitoring that checks on a schedule. |  |
| `tracing` | Distributed tracing: one request followed across services. |  |
| `slo` | Service level objective: the target a service is measured against. |  |
| `on-call` | The person on call who gets paged. |  |
| `status-page` | Public status page. |  |

## messaging (8)

| Type | Stands for | Variants |
| --- | --- | --- |
| `mail-server` | Mail server or SMTP relay. |  |
| `email` | One email message. |  |
| `team-chat` | Team chat channel or notification target. |  |
| `webhook` | Webhook endpoint or an outgoing webhook call. |  |
| `external-api` | Third-party API or SaaS outside your system. |  |
| `payment-provider` | Payment service provider. |  |
| `ticket` | Ticket or issue in a tracker. |  |
| `push-notification` | Push notification to a device. |  |
