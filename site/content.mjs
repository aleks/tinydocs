// The website renders the same Markdown files shipped to users and agents.
export const navigation = [
  {
    label: 'Start',
    pages: ['index', 'getting-started', 'writing', 'environment'],
  },
  {
    label: 'Connect',
    pages: ['api', 'mcp', 'agents', 'opencode', 'claude-code', 'codex', 'cursor'],
  },
  { label: 'Agent workflow', pages: ['approaches', 'verification', 'hooks'] },
  { label: 'Contribute', pages: ['development', 'website'] },
]
export const pages = [
  {
    slug: 'index',
    title: 'Overview',
    source: 'docs/README.md',
    description:
      'A small, local documentation workspace with nested pages, rich text, annotations, API and MCP.',
    gallery: true,
  },
  {
    slug: 'getting-started',
    title: 'Getting started',
    source: 'docs/getting-started.md',
    description: 'Build TinyDocs, start a local workspace and write your first page.',
  },
  {
    slug: 'writing',
    title: 'Write and organize',
    source: 'docs/user-guide.md',
    description:
      'Organize pages, annotate passages, exchange agent feedback, save and restore history.',
  },
  {
    slug: 'environment',
    title: 'Environment and safety',
    source: 'docs/environment.md',
    description: 'Choose database paths, transports, security boundaries and backups.',
  },
  {
    slug: 'api',
    title: 'HTTP API',
    description: 'Machine-readable OpenAPI, route contracts, request schemas and versioned writes.',
  },
  {
    slug: 'mcp',
    title: 'API & MCP reference',
    source: 'docs/reference.md',
    description:
      'Read the complete HTTP and MCP contract, tool arguments, concurrency and safety rules.',
  },
  {
    slug: 'agents',
    title: 'Agent setup',
    source: 'docs/setup-for-agents.md',
    description: 'Configure an approved coding client with scoped policy and optional skills.',
  },
  {
    slug: 'opencode',
    title: 'OpenCode V2',
    source: 'docs/agents/opencode.md',
    description: 'Configure TinyDocs MCP, policy and skills in OpenCode V2.',
  },
  {
    slug: 'claude-code',
    title: 'Claude Code',
    source: 'docs/agents/claude-code.md',
    description: 'Configure TinyDocs MCP, policy and skills in Claude Code.',
  },
  {
    slug: 'codex',
    title: 'Codex',
    source: 'docs/agents/codex.md',
    description: 'Configure TinyDocs MCP and agent instructions in Codex.',
  },
  {
    slug: 'cursor',
    title: 'Cursor',
    source: 'docs/agents/cursor.md',
    description: 'Configure TinyDocs MCP and always-applied documentation policy in Cursor.',
  },
  {
    slug: 'approaches',
    title: 'Integration approaches',
    source: 'docs/approaches.md',
    description: 'Choose between stdio, HTTP, repository instructions and optional agent skills.',
  },
  {
    slug: 'verification',
    title: 'Verify a connection',
    source: 'docs/verification.md',
    description: 'Verify safely with read-only tools before approved write checks.',
  },
  {
    slug: 'hooks',
    title: 'Hooks and plugins',
    source: 'docs/hooks-and-plugins.md',
    description: 'Understand the boundaries of optional client automation.',
  },
  {
    slug: 'development',
    title: 'Developer guidelines',
    source: 'CONTRIBUTING.md',
    description:
      'Go and React quality gates, isolated tests, API/MCP contracts and conventional commits.',
  },
  {
    slug: 'website',
    title: 'Documentation website',
    source: 'site/README.md',
    description: 'Build, preview, verify and publish the separate static documentation site.',
  },
]
