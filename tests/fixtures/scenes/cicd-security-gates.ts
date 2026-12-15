import { defineScene } from '../../../src/model/defineScene'

/**
 * From `git push` to running pods with security gates on the way: SAST and SCA block a
 * vulnerable dependency, the image is signed by digest, and the cluster admits only signed images.
 */
export default defineScene({
  id: 'cicd-security-gates',
  title: 'CI/CD security gates',
  summary: 'Push → scan → build → sign → admission check → deploy, with a vulnerable dependency stopped at the gate.',
  tags: ['devsecops', 'ci/cd', 'supply chain'],
  nodes: {
    dev: { type: 'developer', at: [0, 1.25], label: 'Developer' },
    repo: { type: 'git-repo', at: [1.5, 1.25], label: 'shop-api', sublabel: 'main branch' },
    ci: { type: 'ci-pipeline', at: [3, 1.25], label: 'CI pipeline' },
    sast: { type: 'sast', at: [2.75, 0], label: 'SAST', sublabel: 'Semgrep' },
    sca: { type: 'sca', at: [3.75, 0], label: 'SCA', sublabel: 'Trivy' },
    build: { type: 'image-builder', at: [4.5, 1.25], label: 'Image build', sublabel: 'BuildKit' },
    signer: { type: 'signer', at: [6.5, 1.25], label: 'Sign', sublabel: 'cosign' },
    registry: { type: 'container-registry', at: [5.5, 2.75], label: 'Registry', sublabel: 'OCI' },
    gitops: { type: 'gitops-controller', at: [3, 5], label: 'Argo CD' },
    policy: { type: 'policy-engine', at: [5.5, 5], label: 'Admission', sublabel: 'Kyverno' },
    pods: { type: 'pod', at: [6.75, 5], label: 'shop-api', stack: 3, link: 'request-lifecycle' },
  },
  edges: {
    push: { from: 'dev', to: 'repo', label: 'git push' },
    hook: { from: 'repo', to: 'ci', label: 'webhook' },
    scanCode: { from: 'ci', to: 'sast' },
    scanDeps: { from: 'ci', to: 'sca' },
    gate: { from: 'ci', to: 'build', label: 'gate' },
    digest: { from: 'build', to: 'signer', label: 'digest' },
    pushImage: { from: 'build', to: 'registry', label: 'push', bend: 'v' },
    pushSig: { from: 'signer', to: 'registry', label: 'signature' },
    watch: { from: 'repo', to: 'gitops', label: 'manifests', style: 'dashed', bend: 'v' },
    apply: { from: 'gitops', to: 'policy', label: 'apply' },
    verify: { from: 'policy', to: 'registry', label: 'verify signature', style: 'dashed' },
    admit: { from: 'policy', to: 'pods', label: 'admit' },
    pull: { from: 'registry', to: 'pods', label: 'pull', bend: 'h' },
  },
  groups: {
    ciZone: { label: 'CI', nodes: ['ci', 'sast', 'sca', 'build', 'signer'], tone: 'violet' },
    registryZone: { label: 'Registry', nodes: ['registry'], tone: 'teal' },
    cluster: { label: 'Cluster', nodes: ['gitops', 'policy', 'pods'], tone: 'blue' },
    prod: { label: 'Prod trust boundary', groups: ['cluster'], tone: 'red', style: 'dashed' },
  },
  steps: [
    {
      title: 'A developer pushes',
      short: 'Push',
      body: [
        'A [[developer|dev]] pushes a change to `main` of [[shop-api|repo]], a Java service.',
        'The repository fires a webhook and the [[CI pipeline|ci]] starts. Every gate below runs on every push; nobody has to remember to run it.',
      ],
      show: ['dev', 'repo', 'ci', 'push', 'hook'],
      state: { ci: 'running' },
      sequence: [
        { path: ['dev', 'repo'], kind: 'git', label: 'git push' },
        { path: ['repo', 'ci'], kind: 'event', label: 'webhook' },
      ],
      callout: { kind: 'tip', text: 'Gates in CI are cheap: a finding here costs minutes, the same finding in production costs an incident.' },
      focus: ['dev', 'repo', 'ci'],
    },
    {
      title: 'SAST and SCA in parallel',
      short: 'Scan',
      body: [
        '[[SAST|sast]] reads **your own code** for dangerous patterns: SQL built from strings, unsafe deserialization, hard-coded secrets.',
        '[[SCA|sca]] reads the **dependencies**: it resolves the full dependency tree from the build manifest (`pom.xml`), direct and transitive, and matches every package version against vulnerability databases (CVE, GHSA).',
        'They are independent, so they run as two parallel jobs.',
      ],
      show: ['sast', 'sca', 'scanCode', 'scanDeps', 'ciZone'],
      state: { sast: 'running', sca: 'running' },
      flows: [
        { path: ['ci', 'sast'], kind: 'data', bounce: true, rate: 0.5, label: 'src/' },
        { path: ['ci', 'sca'], kind: 'data', bounce: true, rate: 0.5, label: 'pom.xml' },
      ],
      callout: { kind: 'insight', text: 'Most code in a modern service is not yours: typically 70–90% of what ships comes from open-source dependencies. SAST alone would miss all of it.' },
      focus: ['ci', 'sast', 'sca'],
    },
    {
      title: 'A vulnerable dependency',
      short: 'Blocked',
      body: [
        '[[SAST|sast]] is clean, but [[SCA|sca]] finds `log4j-core 2.14.1`: **CVE-2021-44228** (Log4Shell), CVSS 10.0, remote code execution through a logged string.',
        'The policy is "no critical CVEs", so the [[gate|gate]] stays closed: the image is never built.',
      ],
      show: ['build', 'gate'],
      state: { sast: 'done', sca: 'failed', ci: 'failed', build: 'planned' },
      tags: {
        sast: [{ text: '0 findings', tone: 'green' }],
        sca: [{ text: 'CVE-2021-44228', tone: 'red' }],
      },
      flows: [
        { id: 'finding', path: ['sca', 'ci'], kind: 'alert', label: 'critical', rate: 0.5, delay: 0.7 },
        { path: ['ci', 'build'], kind: 'blocked', rate: 0.5, after: 'finding' },
      ],
      metrics: { 'critical CVEs': 1, gate: 'closed' },
      callout: { kind: 'danger', text: 'A gate that only warns gets ignored. Fail the build on criticals, and give a documented, time-boxed way to accept a risk.' },
      focus: ['ci', 'sast', 'sca', 'build'],
    },
    {
      title: 'Fix and re-run',
      short: 'Fix',
      body: [
        'The [[developer|dev]] bumps the dependency to `log4j-core 2.17.1` and pushes again.',
        'The pipeline re-runs and [[SCA|sca]] now reports no critical findings, so the [[gate|gate]] opens.',
      ],
      state: { ci: 'running', sca: 'running', build: null },
      tags: { sca: null },
      sequence: [
        { path: ['dev', 'repo'], kind: 'git', label: 'bump log4j-core to 2.17.1' },
        { path: ['repo', 'ci'], kind: 'event', label: 'webhook' },
        { path: ['ci', 'sca'], kind: 'data', label: 'rescan' },
        {
          path: ['sca', 'ci'], kind: 'approval', label: '0 critical',
          on: { arrive: { state: { sca: 'done' }, tags: { sca: [{ text: '0 critical', tone: 'green' }] } } },
        },
      ],
      metrics: { 'critical CVEs': 0, gate: 'open' },
      callout: { kind: 'tip', text: 'Dependabot or Renovate can open the bump as a pull request the day the CVE is published.' },
      focus: ['dev', 'repo', 'ci', 'sca'],
    },
    {
      title: 'Build the image',
      short: 'Build',
      body: [
        '[[BuildKit|build]] builds the container image from the Dockerfile and pushes it to the [[registry|registry]].',
        'From here on everything refers to the image by its **digest** `sha256:9f2c…`, not by a tag: a tag can be moved to other content, a digest cannot.',
      ],
      show: ['registry', 'pushImage', 'registryZone'],
      state: { ci: 'done', build: 'running' },
      sequence: [
        { path: ['ci', 'build'], kind: 'data', label: 'build context' },
        {
          path: ['build', 'registry'], kind: 'image', label: 'shop-api@sha256:9f2c…',
          on: { arrive: { state: { build: 'done' } } },
        },
      ],
      focus: ['ci', 'build', 'registry'],
    },
    {
      title: 'Sign the digest',
      short: 'Sign',
      body: [
        '[[cosign|signer]] signs the image digest with the pipeline\'s identity and pushes the signature into the [[registry|registry]], next to the image.',
        'Keyless signing uses a short-lived certificate issued for the CI job\'s OIDC token and records it in a public transparency log, so there is no long-lived key to steal.',
      ],
      show: ['signer', 'digest', 'pushSig'],
      state: { signer: 'running' },
      sequence: [
        { path: ['build', 'signer'], kind: 'data', label: 'sha256:9f2c…' },
        {
          path: ['signer', 'registry'], kind: 'token', label: 'signature',
          on: { arrive: { state: { signer: 'done' }, tags: { signer: [{ text: 'signed', tone: 'green' }] } } },
        },
      ],
      callout: { kind: 'insight', text: 'The signature says **who** built this exact digest. The same step can attach an SBOM attestation, so the cluster can also check **what** is inside.' },
      focus: ['build', 'signer', 'registry'],
    },
    {
      title: 'Admission checks the signature',
      short: 'Admission',
      body: [
        'CI commits the new digest to the deploy manifests; [[Argo CD|gitops]] sees the change and applies it to the cluster.',
        'Before the API server stores the Deployment, the [[admission policy|policy]] fetches the signature from the [[registry|registry]] and checks it was made by **this** pipeline.',
      ],
      show: ['gitops', 'policy', 'watch', 'apply', 'verify', 'cluster', 'prod'],
      state: { policy: 'running' },
      sequence: [
        { path: ['ci', 'repo'], kind: 'git', label: 'bump image digest' },
        { path: ['repo', 'gitops'], kind: 'git', label: 'sync' },
        { path: ['gitops', 'policy'], kind: 'deploy', label: 'apply Deployment' },
        { path: ['policy', 'registry'], kind: 'query', label: 'fetch signature' },
        {
          path: ['registry', 'policy'], kind: 'approval', label: 'signature valid',
          on: { arrive: { state: { policy: 'done' } } },
        },
      ],
      callout: { kind: 'tip', text: 'Only artifacts that passed the gates can cross the **trust boundary**: the cluster trusts the signature, not whoever runs `kubectl`.' },
    },
    {
      title: 'Roll out',
      short: 'Deploy',
      body: [
        'The Deployment is admitted and Kubernetes rolls out new [[pods|pods]] one by one.',
        'Each node pulls the image by digest from the [[registry|registry]], so the pods run exactly the bytes that were scanned and signed.',
      ],
      show: ['pods', 'admit', 'pull'],
      state: { pods: 'running' },
      sequence: [
        { path: ['policy', 'pods'], kind: 'deploy', label: 'create pods' },
        {
          path: ['registry', 'pods'], kind: 'image', label: 'pull sha256:9f2c…',
          on: { arrive: { state: { pods: 'done' }, labels: { pods: 'shop-api v1.4.2' } } },
        },
      ],
      callout: { kind: 'tip', text: 'Click the **shop-api** pods to follow a request through them.' },
    },
    {
      title: 'An unsigned image is refused',
      short: 'Refused',
      body: [
        'Someone commits a manifest pointing at `shop-api:hotfix`, an image built and pushed from a laptop. It has no signature from the pipeline identity.',
        'The [[admission policy|policy]] denies the Deployment, Argo CD reports the sync as failed, and the running [[pods|pods]] keep serving the last good version.',
      ],
      state: { policy: 'warn', gitops: 'failed' },
      flows: [{ path: ['gitops', 'policy'], kind: 'blocked', rate: 0.4 }],
      callout: { kind: 'warn', text: 'Run new policies in **audit** mode first: they log what they would deny, so you find unsigned system images before they block a rollout.' },
    },
  ],
})
