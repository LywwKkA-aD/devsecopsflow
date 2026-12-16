import { defineScene } from '../../model/defineScene'

/** The smallest useful scene: three blocks, two arrows, three steps. Copy it to start your own. */
export default defineScene({
  id: 'examples/hello',
  title: 'Hello: a page is opened',
  summary: 'The smallest useful scene: three blocks, two arrows, three steps.',
  tags: ['example'],
  folder: 'Examples',
  order: 1,
  nodes: {
    user: { type: 'user', at: [0, 0], label: 'Visitor' },
    site: { type: 'web-app', at: [2, 0], label: 'Web site' },
    db: { type: 'database', at: [4, 0], label: 'Database' },
  },
  edges: {
    https: { from: 'user', to: 'site', label: 'HTTPS' },
    sql: { from: 'site', to: 'db', label: 'SQL' },
  },
  steps: [
    {
      title: 'A visitor opens the site',
      short: 'Request',
      body: 'The browser sends a request to the [[web site|site]]. Each step adds to the picture: this one shows two blocks and the arrow between them.',
      show: ['user', 'site', 'https'],
      flows: [{ path: ['user', 'site'], kind: 'req', label: 'GET /' }],
    },
    {
      title: 'The site asks its database',
      short: 'Query',
      body: 'The page needs data, so the site runs a query. A block can change its status in a step: the site is **busy** while it waits.',
      show: ['db', 'sql'],
      state: { site: 'busy' },
      flows: [{ path: ['site', 'db'], kind: 'query', label: 'SELECT', bounce: true }],
    },
    {
      title: 'The page comes back',
      short: 'Response',
      body: 'Rows go to the site, the page goes to the visitor. Movement in a `sequence` runs one after another, and can change the picture when it arrives.',
      callout: { kind: 'tip', text: 'Press Edit to change this scene, or copy the file to start your own.' },
      state: { site: 'ok' },
      sequence: [
        { path: ['db', 'site'], kind: 'data', label: 'rows' },
        { path: ['site', 'user'], kind: 'res', label: '200 OK', on: { arrive: { tags: { user: [{ text: 'page shown', tone: 'green' }] } } } },
      ],
    },
  ],
})
