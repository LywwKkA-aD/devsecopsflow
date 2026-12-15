import { defineScene } from '../../../src/model/defineScene'

/**
 * One page load, hop by hop: name lookup, connection setup, the request, a slow query and the
 * response. Numbers assume a 40 ms round trip between the browser and the data center.
 */
export default defineScene({
  id: 'request-lifecycle',
  title: 'How a request travels',
  summary: 'Follow one page load hop by hop: DNS, TCP + TLS, the request, a slow query and the response.',
  tags: ['basics', 'network'],
  nodes: {
    user: { type: 'user', at: [0, 1], label: 'Аня' },
    browser: { type: 'browser', at: [1.5, 1], label: 'Browser', sublabel: 'shop.example' },
    resolver: { type: 'dns', at: [2.5, 2.5], label: 'DNS resolver', sublabel: '1.1.1.1' },
    authns: { type: 'dns', at: [4.5, 2.5], label: 'Authoritative NS' },
    web: { type: 'server', at: [4, 1], label: 'Web server', sublabel: 'nginx + app' },
    db: { type: 'database', at: [5.5, 1], label: 'Postgres', sublabel: 'products' },
  },
  edges: {
    type: { from: 'user', to: 'browser', label: 'Enter' },
    lookup: { from: 'browser', to: 'resolver', label: 'UDP :53', bend: 'v' },
    recurse: { from: 'resolver', to: 'authns', label: 'cache miss' },
    https: { from: 'browser', to: 'web', label: 'HTTPS :443', weight: 2 },
    sql: { from: 'web', to: 'db', label: 'SQL :5432' },
  },
  groups: {
    prod: { label: 'Production (shipped by CI/CD)', nodes: ['web', 'db'], tone: 'blue', link: 'cicd-security-gates' },
  },
  steps: [
    {
      title: 'You hit Enter',
      short: 'Enter',
      body: [
        '[[Аня|user]] types `shop.example` into the [[browser|browser]] and presses Enter.',
        'Before a single byte of the page can arrive the browser needs three things: an **IP address**, an **encrypted connection** and an answer from the server.',
      ],
      show: ['user', 'browser', 'type'],
      state: { browser: 'busy' },
      flows: [{ path: ['user', 'browser'], kind: 'req', rate: 0.5 }],
      callout: { kind: 'tip', text: 'Use ← → or the step list to follow the request. Every number on the right is for a 40 ms round trip.' },
      focus: ['user', 'browser'],
    },
    {
      title: 'Find the address',
      short: 'DNS',
      body: [
        'The browser and OS caches are empty, so the browser asks the [[DNS resolver|resolver]] for the `A` record of `shop.example`.',
        'The resolver has no fresh answer either. It asks the [[authoritative name server|authns]] of the zone and passes the answer back: `203.0.113.7`.',
      ],
      show: ['resolver', 'authns', 'lookup', 'recurse'],
      flows: [{ path: ['browser', 'resolver', 'authns'], kind: 'query', bounce: true, rate: 0.4, label: 'A?' }],
      tags: { resolver: [{ text: '→ 203.0.113.7', tone: 'amber' }] },
      metrics: { dns: '28 ms' },
      callout: { kind: 'tip', text: 'Answers are cached for their **TTL** (here 300 s). The next lookup of this name within 5 minutes costs ~0 ms.' },
    },
    {
      title: 'Open a secure connection',
      short: 'TCP + TLS',
      body: [
        '**TCP** needs one round trip: `SYN` out, `SYN-ACK` back. The final `ACK` rides along with the first TLS message, so it costs nothing extra.',
        '**TLS 1.3** needs one more: the `ClientHello` already carries a key share, and the [[web server|web]] answers with its certificate and `Finished`. After 2 round trips the request can go.',
      ],
      show: ['web', 'https'],
      state: { browser: 'running' },
      sequence: [
        { path: ['browser', 'web'], kind: 'ping', label: 'SYN' },
        { path: ['web', 'browser'], kind: 'ping', label: 'SYN-ACK' },
        { path: ['browser', 'web'], kind: 'ping', label: 'ACK + ClientHello' },
        {
          path: ['web', 'browser'], kind: 'ping', label: 'ServerHello, cert, Finished',
          on: { arrive: { tags: { browser: [{ text: 'TLS 1.3', tone: 'green' }] } } },
        },
      ],
      metrics: { connect: '80 ms' },
      callout: { kind: 'insight', text: 'TLS 1.2 needed two round trips for its handshake. With TLS 1.3, a resumed session can even send the request in the first flight (0-RTT), but only safely for idempotent requests, because 0-RTT data can be replayed.' },
    },
    {
      title: 'Send the request',
      short: 'Request',
      body: [
        'The browser sends `GET /products?cat=42` over the encrypted connection.',
        'The [[web server|web]] renders the page and needs the product list, so it queries [[Postgres|db]].',
      ],
      show: ['db', 'sql', 'prod'],
      state: { web: 'running' },
      sequence: [
        { path: ['browser', 'web'], kind: 'req', label: 'GET /products' },
        { path: ['web', 'db'], kind: 'query', label: 'SELECT products' },
      ],
      metrics: { request: 'in flight' },
      callout: { kind: 'tip', text: 'Click the **Production** zone to see how this code was built, scanned, signed and deployed.' },
    },
    {
      title: 'A slow query',
      short: 'Slow query',
      body: [
        'There is no index on `products.category_id`, so [[Postgres|db]] reads the whole table: a **sequential scan** of 4 million rows.',
        'The [[web server|web]] waits. Everything else so far took ~110 ms; this one query takes 1.2 s.',
      ],
      state: { db: 'warn', web: 'busy' },
      tags: { db: [{ text: 'seq scan 1.2 s', tone: 'amber' }] },
      flows: [{ path: ['web', 'db'], kind: 'query', bounce: true, rate: 0.4 }],
      metrics: { request: '1 260 ms' },
      callout: { kind: 'warn', text: '`CREATE INDEX ON products (category_id)` turns the scan into an index lookup: ~1 200 ms → ~3 ms. `EXPLAIN ANALYZE` shows which one you get.' },
      focus: ['web', 'db'],
    },
    {
      title: 'The response',
      short: 'Response',
      body: [
        'The rows come back, the [[web server|web]] renders HTML and streams `200 OK` to the [[browser|browser]], which starts painting as soon as the first bytes arrive.',
        'Total: **1.4 s**, and 1.2 s of it was one missing index.',
      ],
      state: { web: 'done', browser: 'done' },
      tags: { browser: [{ text: '200 OK', tone: 'green' }] },
      flows: [{ path: ['db', 'web', 'browser'], kind: 'res', label: '200 OK', rate: 0.4 }],
      metrics: { download: '45 ms', total: '1 413 ms' },
      callout: { kind: 'insight', text: 'DNS and the handshakes are paid once per connection. **Keep-alive** and HTTP/2 reuse the connection, so the next requests cost only the request itself.' },
    },
  ],
})
