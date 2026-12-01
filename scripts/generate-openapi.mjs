// Generate the public contract from a small, reviewable source. No network access.
import { readFile, writeFile } from 'node:fs/promises'

const ref = (name) => ({ $ref: `#/components/schemas/${name}` })
const id = { type: 'integer', format: 'int64', minimum: 1 }
const text = { type: 'string' }
const title = {
  type: 'string',
  minLength: 1,
  maxLength: 300,
  description: 'Nonblank, at most 300 UTF-8 bytes (not Unicode code points).',
}
const parent = { anyOf: [id, { type: 'null' }] }
const object = (properties, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})
const array = (name) => ({ type: 'array', items: ref(name) })
const nodeFields = {
  id,
  project_id: id,
  parent_id: parent,
  kind: { enum: ['page', 'folder'] },
  title,
  content: {
    type: 'string',
    description:
      'Rich-text HTML, up to 1,000,000 UTF-8 bytes. Empty for folders; not Markdown. Mermaid diagrams use <pre data-type="mermaid"><code>HTML-escaped Mermaid source</code></pre>; store source, not generated SVG. Browser preview limits do not change the stored content contract.',
  },
  version: id,
  updated_at: { type: 'string', format: 'date-time' },
}
const schemas = {
  Project: object({ id, name: title }),
  Node: object(nodeFields),
  Revision: object({
    id,
    node_id: id,
    title,
    content: text,
    version: id,
    created_at: { type: 'string', format: 'date-time' },
  }),
  Workspace: object({ projects: array('Project'), nodes: array('Node') }),
  ProjectWorkspace: object({ project: ref('Project'), nodes: array('Node') }),
  SearchResult: object({
    nodes: array('Node'),
    total: { type: 'integer', minimum: 0 },
  }),
  Version: object({
    version: text,
    revision: text,
    modified: { type: 'boolean' },
  }),
  OK: object({ ok: { type: 'boolean', const: true } }),
  Error: object({ error: text }),
  ProjectInput: object({ name: title }),
  CreateNode: object(
    {
      project_id: id,
      parent_id: parent,
      kind: nodeFields.kind,
      title,
      content: nodeFields.content,
    },
    ['project_id', 'kind', 'title'],
  ),
  UpdateNode: object({ ...nodeFields }, ['version']),
  RestoreInput: object({ version: id, revision_version: id }),
}
const response = (schema) => ({
  description: 'Success',
  content: { 'application/json': { schema } },
})
const input = (schema) => ({
  required: true,
  content: { 'application/json': { schema } },
})
const idParam = { name: 'id', in: 'path', required: true, schema: id }
const query = (name, schema, required = false) => ({
  name,
  in: 'query',
  required,
  schema,
})
const operation = (operationId, summary, result, { body, params = [], errors = true } = {}) => ({
  operationId,
  summary,
  ...(params.length ? { parameters: params } : {}),
  ...(body ? { requestBody: input(body) } : {}),
  responses: {
    200: response(result),
    ...(errors
      ? Object.fromEntries(
          [400, 404, 409, 500, 503].map((code) => [
            code,
            {
              description: {
                400: 'Invalid input',
                404: 'Not found',
                409: 'Stale version or nonempty container',
                500: 'Internal error',
                503: 'Unavailable; reconcile before another write',
              }[code],
              content: { 'application/json': { schema: ref('Error') } },
            },
          ]),
        )
      : {}),
  },
})
const paths = {
  '/version': {
    get: operation('getVersion', 'Read build identity', ref('Version')),
  },
  '/openapi.json': {
    get: operation(
      'getOpenAPI',
      'Read this OpenAPI contract',
      { type: 'object', additionalProperties: true },
      { errors: false },
    ),
  },
  '/workspace': {
    get: operation('getWorkspace', 'Read the complete consistent workspace', ref('Workspace')),
  },
  '/projects': {
    post: operation('createProject', 'Create a project', ref('Project'), {
      body: ref('ProjectInput'),
    }),
  },
  '/projects/{id}': {
    get: operation('getProject', 'Read a project and all its nodes', ref('ProjectWorkspace'), {
      params: [idParam],
    }),
    patch: operation('renameProject', 'Rename a project (not version-guarded)', ref('OK'), {
      params: [idParam],
      body: ref('ProjectInput'),
    }),
    delete: operation(
      'deleteProject',
      'Permanently delete an empty project; no cascade',
      ref('OK'),
      { params: [idParam] },
    ),
  },
  '/nodes': {
    post: operation('createNode', 'Create a page or folder', ref('Node'), {
      body: ref('CreateNode'),
    }),
  },
  '/nodes/{id}': {
    get: operation('getNode', 'Read a node before editing', ref('Node'), {
      params: [idParam],
    }),
    patch: operation(
      'updateNode',
      'Versioned partial update; omitted fields preserved; parent_id:null moves to root',
      ref('Node'),
      { params: [idParam], body: ref('UpdateNode') },
    ),
    delete: operation('deleteNode', 'Delete an empty node and its history; no cascade', ref('OK'), {
      params: [idParam, query('version', id, true)],
    }),
  },
  '/nodes/{id}/revisions': {
    get: operation(
      'getNodeHistory',
      'Read page revisions newest first; empty for folders',
      array('Revision'),
      { params: [idParam] },
    ),
  },
  '/nodes/{id}/restore': {
    post: operation(
      'restoreNode',
      'Restore historical title/content as a new revision, preserving location',
      ref('Node'),
      { params: [idParam], body: ref('RestoreInput') },
    ),
  },
  '/search': {
    get: operation(
      'searchDocuments',
      'Search literal title and visible HTML text',
      ref('SearchResult'),
      {
        params: [
          query('query', title, true),
          query('project_id', id),
          query('limit', {
            type: 'integer',
            minimum: 1,
            maximum: 100,
            default: 20,
          }),
        ],
      },
    ),
  },
}
const spec = {
  openapi: '3.1.0',
  info: {
    title: 'TinyDocs API',
    version: '1.0.0',
    description:
      'Local single-user API. No authentication or project-level access control. Keep private. Never blindly retry writes; read to reconcile. Versioned node updates prevent stale overwrites. Security rejections and routing errors may return plain-text 403/404/405.',
  },
  servers: [{ url: 'http://127.0.0.1:8081/api' }],
  paths,
  components: { schemas },
}
const output = new URL('../docs/openapi.json', import.meta.url)
const contents = JSON.stringify(spec, null, 2) + '\n'
if (process.argv.includes('--check')) {
  if ((await readFile(output, 'utf8')) !== contents)
    throw new Error('docs/openapi.json is stale. Run node scripts/generate-openapi.mjs')
} else await writeFile(output, contents)
