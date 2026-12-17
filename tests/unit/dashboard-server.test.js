const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('events')
const fs = require('fs')
const http = require('http')
const os = require('os')
const path = require('path')

const { _private, startDashboardServer } = require('../../src/dashboard/server')
const { localDashboardCapabilities } = require('../../src/dashboard/api/capabilities')
const { buildRunDetails } = require('../../src/dashboard/shared/run-details')
const { appendFollowupRunsToWorkflow } = require('../../src/workflows/followups/persistence')
const { appendEventLog } = require('../../src/workflows/events/runner-event-log')
const { readDashboardInstance } = require('../../src/runtime/local/mcp-instance-registry')
const { controlPlaneAgentRunId } = require('../../src/control-plane/entity-ids')

/** @param {string} url @param {{ token?: string, cookie?: string, headers?: Record<string, string> }} [options] */
function requestJson(url, { token, cookie, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    http.get(url, {
      headers: {
        ...headers,
        ...(token ? { 'x-nax-token': token } : {}),
        ...(cookie ? { cookie } : {}),
      },
    }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => { body += chunk })
      res.on('end', () => {
        const payload = body ? JSON.parse(body) : null
        resolve({ statusCode: res.statusCode, headers: res.headers, payload })
      })
    }).on('error', reject)
  })
}

/** @param {string} url @param {{ token?: string, cookie?: string, headers?: Record<string, string> }} [options] */
function requestText(url, { token, cookie, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    http.get(url, {
      headers: {
        ...headers,
        ...(token ? { 'x-nax-token': token } : {}),
        ...(cookie ? { cookie } : {}),
      },
    }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => { body += chunk })
      res.on('end', () => resolve({ statusCode: res.statusCode, headers: res.headers, body }))
    }).on('error', reject)
  })
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function postJson(url, token, payload) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload || {})
    const req = http.request(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(body),
        ...(token ? { 'x-nax-token': token } : {}),
      },
    }, (res) => {
      let responseBody = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => { responseBody += chunk })
      res.on('end', () => {
        const payload = responseBody ? JSON.parse(responseBody) : null
        resolve({ statusCode: res.statusCode, headers: res.headers, payload })
      })
    })
    req.on('error', reject)
    req.end(body)
  })
}

function tmpRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'nax-dashboard-server-'))
}

test('run details follow-up targets are labelled by step and sorted newest first', () => {
  const projectRoot = tmpRoot()
  const runDir = path.join(projectRoot, '.nax', 'workflows', 'run-1')
  const firstStepDir = path.join(runDir, 'artifacts', 'steps', '01-review')
  const secondStepDir = path.join(runDir, 'artifacts', 'steps', '02-cross-review')
  fs.mkdirSync(firstStepDir, { recursive: true })
  fs.mkdirSync(secondStepDir, { recursive: true })
  fs.writeFileSync(path.join(runDir, 'artifacts', 'summary.md'), '# Workflow\n')
  fs.writeFileSync(path.join(firstStepDir, 'step.json'), JSON.stringify({ id: 'review', title: 'Review', status: 'completed' }))
  fs.writeFileSync(path.join(firstStepDir, 'summary.md'), '# Review\n')
  fs.writeFileSync(path.join(secondStepDir, 'step.json'), JSON.stringify({ id: 'cross-review', title: 'Cross Review', status: 'completed' }))
  fs.writeFileSync(path.join(secondStepDir, 'summary.md'), '# Cross Review\n')

  const details = buildRunDetails({ dir: runDir, status: 'completed' })

  assert.deepEqual(details.followupTargets.map((target) => target.label), [
    'Step 2: Cross Review step summary',
    'Step 1: Review step summary',
    'Workflow summary',
  ])
  assert.deepEqual(details.followupArtifacts.filter((artifact) => !artifact.advanced).map((artifact) => artifact.label), [
    'Workflow summary',
    'Step 2: Cross Review step summary',
    'Step 1: Review step summary',
  ])
  assert.equal(details.followupTargets[0].stepNumber, 2)
  assert.equal(details.followupArtifacts[0].stepNumber, 0)
  assert.equal(details.followupArtifacts[0].defaultSelected, true)
  assert.equal(details.followupTargets[0].isDefault, true)
})

function writeProjectFlow(projectRoot, id, { title = id } = {}) {
  const flowDir = path.join(projectRoot, '.github', 'nax-flows', id)
  fs.mkdirSync(path.join(flowDir, 'prompts'), { recursive: true })
  fs.writeFileSync(path.join(flowDir, 'flow.yml'), [
    `id: ${id}`,
    `title: ${title}`,
    'description: Project-local dashboard flow',
    'defaults:',
    '  agents: [codex]',
    'steps:',
    '  - id: one',
    '    title: One',
    '    prompt: prompts/one.md',
    '',
  ].join('\n'))
  fs.writeFileSync(path.join(flowDir, 'prompts', 'one.md'), '---\ntitle: One\n---\n\nPrompt\n')
}

function writeFollowupRunFixture(projectRoot, runId = 'fixture-followup-run') {
  const dir = path.join(projectRoot, '.nax', 'workflows', runId)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'workflow.json'), JSON.stringify({
    schemaVersion: 1,
    runId,
    flowId: 'review',
    flowTitle: 'Review',
    status: 'completed',
    transport: 'netlify-api',
    branch: 'main',
    target: {
      branch: 'main',
      sha: '0123456789abcdef0123456789abcdef01234567',
      sourceType: 'current-branch',
    },
    options: {
      branch: 'main',
      netlifySiteId: 'fixture-site-id',
      transport: 'netlify-api',
      stepAgents: {
        review: ['codex'],
      },
    },
    createdAt: '2026-06-19T00:00:00.000Z',
    updatedAt: '2026-06-19T00:01:00.000Z',
    dir,
    flow: {
      id: 'review',
      title: 'Review',
      steps: [
        { id: 'review', title: 'Review', agents: ['codex'], submit: 'new-run' },
      ],
    },
    steps: [{
      id: 'review',
      title: 'Review',
      status: 'completed',
      agents: ['codex'],
      runs: [{ agent: 'codex', status: 'completed', runnerId: 'runner-1', sessionId: 'session-1' }],
    }],
  }, null, 2))
  const artifactsDir = path.join(dir, 'artifacts')
  const stepDir = path.join(artifactsDir, 'steps', '01-review')
  const runnerDir = path.join(stepDir, 'agent-runners')
  fs.mkdirSync(runnerDir, { recursive: true })
  fs.writeFileSync(path.join(artifactsDir, 'summary.md'), '# Review summary\n\nFinal workflow summary.\n')
  fs.writeFileSync(path.join(stepDir, 'step.json'), JSON.stringify({
    id: 'review',
    title: 'Review',
    status: 'completed',
  }, null, 2))
  fs.writeFileSync(path.join(stepDir, 'summary.md'), '# Review\n\nStep summary.\n')
  fs.writeFileSync(path.join(runnerDir, 'codex.json'), JSON.stringify({
    stepId: 'review',
    agent: 'codex',
    status: 'completed',
    runnerId: 'runner-1',
    sessionId: 'session-1',
  }, null, 2))
  fs.writeFileSync(path.join(runnerDir, 'codex.md'), '# Codex result\n\nFinal result text.\n')
  return { runId, dir, artifactsDir, stepDir, runnerDir }
}

function setWorkflowMtime(dir, iso) {
  const time = new Date(iso)
  fs.utimesSync(path.join(dir, 'workflow.json'), time, time)
}

test('dashboard extracts durable workflow run id from runner output', () => {
  const output = [
    'Run 2026-06-19T04-40-05-602Z-do-next',
    'Flow: Do Next',
    'State: /repo/.nax/workflows/2026-06-19T04-40-05-602Z-do-next/workflow.json',
  ].join('\n')

  assert.equal(_private.extractDurableRunId(output), '2026-06-19T04-40-05-602Z-do-next')
})

test('dashboard matches active live runs to nearby durable workflow state', () => {
  const durableRunId = '2026-06-25T20-00-46-405Z-local-smoke-test'
  const matched = _private.durableRunIdFromActiveRunStates([
    {
      runId: '2026-06-25T19-57-00-000Z-local-smoke-test',
      flowId: 'local-smoke-test',
      createdAt: '2026-06-25T19:57:00.000Z',
    },
    {
      runId: durableRunId,
      flowId: 'local-smoke-test',
      createdAt: '2026-06-25T20:00:46.405Z',
    },
    {
      runId: '2026-06-25T20-00-48-000Z-review',
      flowId: 'review',
      createdAt: '2026-06-25T20:00:48.000Z',
    },
  ], {
    id: '2026-06-25T20-00-39-770Z-local-smoke-test',
    flowId: 'local-smoke-test',
    startedAt: '2026-06-25T20:00:39.770Z',
  })

  assert.equal(matched, durableRunId)
})

test('dashboard projected workflow activity combines live and durable state', () => {
  const live = { id: 'run-1', runId: 'run-1', flowId: 'review', status: 'running' }
  assert.deepEqual(_private.projectedWorkflowActivity({
    flowId: 'review',
    liveRun: live,
    durableStates: [],
  }), { active: true, staleLive: false, source: 'live' })

  assert.deepEqual(_private.projectedWorkflowActivity({
    flowId: 'review',
    liveRun: null,
    durableStates: [{
      runId: 'run-2',
      flowId: 'review',
      status: 'completed',
      steps: [{ id: 'one', status: 'running', runs: [{ agent: 'codex', status: 'submitted' }] }],
    }],
  }), { active: true, staleLive: false, source: 'durable', runId: 'run-2' })

  assert.deepEqual(_private.projectedWorkflowActivity({
    flowId: 'review',
    liveRun: live,
    durableStates: [{
      runId: 'run-1',
      flowId: 'review',
      status: 'completed',
      steps: [{ id: 'one', status: 'completed', runs: [{ agent: 'codex', status: 'completed' }] }],
    }],
  }), { active: false, staleLive: true, source: 'live' })
})

test('dashboard builds compact step status snapshots from workflow state', () => {
  const snapshot = _private.stepStatusSnapshot({
    steps: [
      { id: 'review', title: 'Review', status: 'running', agents: ['claude', 'codex'], runs: [{}, {}] },
      { id: 'synthesize', title: 'Synthesize', status: 'completed', agents: ['codex'], runs: [{}] },
      { title: 'Missing id', status: 'running' },
    ],
  })

  assert.deepEqual(snapshot, [
    {
      stepId: 'review',
      title: 'Review',
      status: 'running',
      agents: ['claude', 'codex'],
      runCount: 2,
    },
    {
      stepId: 'synthesize',
      title: 'Synthesize',
      status: 'completed',
      agents: ['codex'],
      runCount: 1,
    },
  ])
})

test('dashboard parses runner event JSONL across chunks and reports malformed lines', () => {
  const events = []
  const errors = []
  const parser = _private.createRunnerEventParser({
    onEvent: (event) => events.push(event),
    onError: (error) => errors.push(error),
  })

  parser.push('{"type":"workflow_started","seq":1')
  parser.push(',"runId":"run-1"}\nnot-json\n{"type":"unknown_future_event","seq":2}\n')
  parser.push('{"seq":3}\n{"type":"tail","seq":4}')
  parser.end()

  assert.deepEqual(events.map((event) => event.type), ['workflow_started', 'unknown_future_event', 'tail'])
  assert.equal(errors.length, 2)
  assert.equal(errors[0].code, 'parse_runner_event')
  assert.equal(errors[1].code, 'missing_runner_event_type')
})

test('dashboard server exposes health, workflow list, and graph routes', async () => {
  const server = await startDashboardServer({ projectRoot: process.cwd(), initialWorkflow: 'review' })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const health = await requestJson(`${base}/api/health`)
    assert.equal(health.statusCode, 200)
    assert.equal(health.payload.ok, true)
    assert.equal(Object.hasOwn(health.payload, 'projectRoot'), false)
    assert.equal(Object.hasOwn(health.payload, 'branches'), false)
    assert.equal(health.payload.tokenRequiredForSensitiveReads, true)
    assert.deepEqual(health.payload.capabilities, localDashboardCapabilities({ canPlanRuns: true }))

    const workflows = await requestJson(`${base}/api/workflows`)
    assert.equal(workflows.statusCode, 401)
    assert.equal(String(workflows.headers['set-cookie'] || ''), '')

    const authenticatedHealth = await requestJson(`${base}/api/health`, { token: server.token })
    assert.equal(authenticatedHealth.statusCode, 200)
    assert.equal(authenticatedHealth.payload.projectRoot, process.cwd())
    assert.ok(Array.isArray(authenticatedHealth.payload.branches))
    if (authenticatedHealth.payload.currentBranch) {
      assert.ok(authenticatedHealth.payload.branches.includes(authenticatedHealth.payload.currentBranch))
    }
    assert.match(String(authenticatedHealth.headers['set-cookie'] || ''), /nax_dashboard_token=/)

    const authenticatedWorkflows = await requestJson(`${base}/api/workflows`, { token: server.token })
    assert.equal(authenticatedWorkflows.statusCode, 200)
    assert.match(String(authenticatedWorkflows.headers['set-cookie'] || ''), /nax_dashboard_token=/)
    assert.ok(authenticatedWorkflows.payload.count >= 14)
    assert.ok(authenticatedWorkflows.payload.items.some((workflow) => workflow.id === 'review'))

    const unauthenticatedGraph = await requestJson(`${base}/api/workflows/review/graph`)
    assert.equal(unauthenticatedGraph.statusCode, 401)

    const graph = await requestJson(`${base}/api/workflows/review/graph`, { token: server.token })
    assert.equal(graph.statusCode, 200)
    assert.equal(graph.payload.workflow.id, 'review')
    assert.equal(graph.payload.graph.nodes.length, 3)
    assert.equal(graph.payload.graph.edges.length, 2)
  } finally {
    await server.close()
  }
})

test('dashboard health reports hosted web capability limits', async () => {
  const server = await startDashboardServer({
    projectRoot: process.cwd(),
    env: {
      ...process.env,
      NAX_DASHBOARD_DEPLOYMENT_MODE: 'web',
    },
  })
  try {
    const health = await requestJson(`http://127.0.0.1:${server.port}/api/health?token=${server.token}`)
    assert.equal(health.statusCode, 200)
    assert.equal(health.payload.capabilities.deploymentMode, 'web')
    assert.equal(health.payload.capabilities.canOpenLocalFiles, false)
    assert.equal(health.payload.capabilities.canStartRuns, false)
    assert.equal(health.payload.capabilities.canDryRun, false)
  } finally {
    await server.close()
  }
})

test('dashboard server requires auth for sensitive run reads and rejects untrusted Host headers', async () => {
  const projectRoot = tmpRoot()
  const { runId } = writeFollowupRunFixture(projectRoot, 'secure-run')
  const server = await startDashboardServer({ projectRoot })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const unauthenticatedRuns = await requestJson(`${base}/api/runs`)
    assert.equal(unauthenticatedRuns.statusCode, 401)

    const authenticatedRuns = await requestJson(`${base}/api/runs`, { token: server.token })
    assert.equal(authenticatedRuns.statusCode, 200)

    const unauthenticatedDetails = await requestJson(`${base}/api/runs/${runId}/details`)
    assert.equal(unauthenticatedDetails.statusCode, 401)

    const authenticatedDetails = await requestJson(`${base}/api/runs/${runId}/details`, { token: server.token })
    assert.equal(authenticatedDetails.statusCode, 200)

    const cookie = _private.sessionCookieHeader(server.token)
    const cookieDetails = await requestJson(`${base}/api/runs/${runId}/details`, { cookie })
    assert.equal(cookieDetails.statusCode, 200)

    const rejectedHost = await requestJson(`${base}/api/health`, { headers: { host: 'evil.example' } })
    assert.equal(rejectedHost.statusCode, 403)
    assert.equal(authenticatedDetails.headers['x-content-type-options'], 'nosniff')
    assert.equal(authenticatedDetails.headers['referrer-policy'], 'no-referrer')
  } finally {
    await server.close()
  }
})

test('dashboard server startup url includes a removable session token', async () => {
  const server = await startDashboardServer({ projectRoot: process.cwd(), initialWorkflow: 'review' })
  try {
    const url = new URL(server.url)
    assert.equal(url.pathname, '/')
    assert.equal(url.searchParams.get('token'), server.token)
    assert.equal(url.searchParams.get('workflow'), 'review')
  } finally {
    await server.close()
  }
})

test('dashboard advertisement publishes authenticated project identity and cleans up instance-safely', async () => {
  const projectRoot = tmpRoot()
  const registry = { tempDir: tmpRoot(), userId: 'test-user', env: {} }
  const server = await startDashboardServer({ projectRoot, advertiseMcp: true, mcpRegistry: registry })
  const record = readDashboardInstance(projectRoot, registry)
  try {
    assert.equal(record?.instanceId, server.mcpInstanceId)
    assert.equal(record?.projectId, server.projectId)
    assert.equal(record?.origin, `http://127.0.0.1:${server.port}`)
    const health = await requestJson(`${record?.origin}/api/health`, { token: server.token })
    assert.equal(health.statusCode, 200)
    assert.equal(health.payload.projectId, server.projectId)
    assert.equal(health.payload.version, record?.version)
  } finally {
    await server.close()
  }
  assert.equal(readDashboardInstance(projectRoot, registry), null)
})

test('dashboard server startup url can deep link to run details', async () => {
  const server = await startDashboardServer({ projectRoot: process.cwd(), initialPath: '/runs/run-1/details' })
  try {
    const url = new URL(server.url)
    assert.equal(url.pathname, '/runs/run-1/details')
    assert.equal(url.searchParams.get('token'), server.token)
    assert.equal(url.searchParams.get('workflow'), null)
  } finally {
    await server.close()
  }
})

test('dashboard html only bootstraps auth with an explicit session token', async () => {
  const server = await startDashboardServer({ projectRoot: process.cwd(), initialWorkflow: 'review', distDir: path.join(os.tmpdir(), 'missing-nax-dist') })
  try {
    const html = await requestText(`http://127.0.0.1:${server.port}/`)
    assert.equal(html.statusCode, 200)
    assert.doesNotMatch(html.body, new RegExp(server.token))
    assert.equal(String(html.headers['set-cookie'] || ''), '')

    const queryHtml = await requestText(`http://127.0.0.1:${server.port}/?token=${server.token}`)
    assert.equal(queryHtml.statusCode, 200)
    assert.equal(String(queryHtml.headers['set-cookie'] || ''), '')

    const authenticatedHtml = await requestText(`http://127.0.0.1:${server.port}/`, { token: server.token })
    assert.equal(authenticatedHtml.statusCode, 200)
    assert.doesNotMatch(authenticatedHtml.body, new RegExp(server.token))
    assert.match(String(authenticatedHtml.headers['set-cookie'] || ''), /nax_dashboard_token=/)
    assert.match(String(authenticatedHtml.headers['set-cookie'] || ''), /HttpOnly/)
    assert.match(String(authenticatedHtml.headers['set-cookie'] || ''), /SameSite=Strict/)
  } finally {
    await server.close()
  }
})

test('dashboard server discovers project workflows before bundled workflows', async () => {
  const projectRoot = tmpRoot()
  writeProjectFlow(projectRoot, 'conversion-audit', { title: 'Conversion Audit' })
  const server = await startDashboardServer({ projectRoot })
  try {
    const workflows = await requestJson(`http://127.0.0.1:${server.port}/api/workflows`, { token: server.token })
    assert.equal(workflows.statusCode, 200)
    assert.equal(workflows.payload.items[0].id, 'conversion-audit')
    assert.equal(workflows.payload.items[0].source, 'project')
    assert.equal(workflows.payload.items[0].sourceLabel, 'project .github/nax-flows')
  } finally {
    await server.close()
  }
})

test('dashboard server returns structured 404 for unknown workflows', async () => {
  const server = await startDashboardServer({ projectRoot: process.cwd() })
  try {
    const response = await requestJson(`http://127.0.0.1:${server.port}/api/workflows/nope/graph`, { token: server.token })
    assert.equal(response.statusCode, 404)
    assert.equal(response.payload.error.code, 'not_found')
    assert.match(response.payload.error.message, /Unknown flow "nope"/)
  } finally {
    await server.close()
  }
})

test('dashboard server plans and idempotently starts an immutable MCP run through application APIs', async () => {
  const projectRoot = tmpRoot()
  writeProjectFlow(projectRoot, 'control-plane-flow', { title: 'Control Plane Flow' })
  let starts = 0
  const server = await startDashboardServer({
    projectRoot,
    netlifyAccess: {
      ok: true,
      code: 'ok',
      message: 'Accessible.',
      account: { email: 'test@example.com' },
      site: { id: 'site_test', name: 'test-site', accountSlug: 'team-test' },
    },
    netlifyContext: {
      account: { email: 'test@example.com' },
      linkedSites: [],
      target: {
        siteId: 'site_test',
        name: 'test-site',
        adminUrl: '',
        source: 'test',
        configSource: '',
        filter: '',
        accessible: true,
        accessCode: 'ok',
        reason: 'Test target.',
      },
      targetError: '',
    },
    controlPlaneIdentity: {
      scope: { scopeId: 'scope_test', projectId: 'project_test' },
      actor: { actorId: 'actor_test', kind: 'local-session', authenticated: true },
    },
    resolveControlPlaneGitTarget: ({ options }) => ({
      branch: String(options.branch || 'main'),
      ref: `origin/${String(options.branch || 'main')}`,
      sha: '0123456789abcdef0123456789abcdef01234567',
      sourceType: 'explicit-branch',
      verified: true,
      caveats: [],
    }),
    workflowExecutionBackend: {
      async startPlan(plan) {
        starts += 1
        return { run: { runId: 'run_control_plane', workflowId: plan.workflowId, status: 'running', source: 'mcp' }, accepted: true, replayed: false }
      },
      async reconcilePlan(plan) {
        return plan.runId
          ? { run: { runId: plan.runId, workflowId: plan.workflowId, status: 'running', source: 'mcp' }, accepted: false, replayed: true }
          : null
      },
    },
  })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const planned = await postJson(`${base}/api/run-plans/workflows/control-plane-flow`, server.token, {
      branch: 'main',
      instances: [{ agent: 'codex' }],
    })
    assert.equal(planned.statusCode, 201, planned.payload?.error?.message)
    assert.equal(planned.payload.plan.workflowId, 'control-plane-flow')
    assert.equal(planned.payload.plan.target.siteId, 'site_test')
    assert.equal(planned.payload.plan.target.accountSlug, 'team-test')
    assert.equal(planned.payload.plan.expectedAgentRuns, 1)

    const planId = planned.payload.plan.planId
    const read = await requestJson(`${base}/api/run-plans/${encodeURIComponent(planId)}`, { token: server.token })
    assert.equal(read.statusCode, 200)
    assert.equal(read.payload.plan.planId, planId)
    assert.equal(Object.hasOwn(read.payload.plan, 'normalizedInput'), false)

    const first = await postJson(`${base}/api/run-plans/${encodeURIComponent(planId)}/start`, server.token, { requestId: 'request_test' })
    const replay = await postJson(`${base}/api/run-plans/${encodeURIComponent(planId)}/start`, server.token, { requestId: 'request_test' })
    assert.equal(first.statusCode, 202, first.payload?.error?.message)
    assert.equal(replay.statusCode, 202, replay.payload?.error?.message)
    assert.equal(first.payload.run.runId, 'run_control_plane')
    assert.equal(replay.payload.run.runId, 'run_control_plane')
    assert.equal(replay.payload.replayed, true)
    assert.equal(starts, 1)
  } finally {
    await server.close()
  }
})

test('dashboard server serves built static assets when dist exists', async () => {
  const distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nax-dashboard-dist-'))
  fs.mkdirSync(path.join(distDir, 'assets'), { recursive: true })
  fs.writeFileSync(path.join(distDir, 'index.html'), '<script type="module" src="/assets/app.js"></script>')
  fs.writeFileSync(path.join(distDir, 'assets', 'app.js'), 'console.log("ok")\n')

  const server = await startDashboardServer({ projectRoot: process.cwd(), distDir })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const html = await requestText(`${base}/`)
    assert.equal(html.statusCode, 200)
    assert.match(html.body, /assets\/app\.js/)

    const script = await requestText(`${base}/assets/app.js`)
    assert.equal(script.statusCode, 200)
    assert.match(String(script.headers['content-type']), /text\/javascript/)
    assert.equal(script.body, 'console.log("ok")\n')

    const spaRoute = await requestText(`${base}/runs/example`)
    assert.equal(spaRoute.statusCode, 200)
    assert.match(spaRoute.body, /assets\/app\.js/)

    const missingAsset = await requestJson(`${base}/assets/missing.js`)
    assert.equal(missingAsset.statusCode, 404)
    assert.equal(missingAsset.payload.error.code, 'not_found')

    const missingFile = await requestJson(`${base}/favicon.ico`)
    assert.equal(missingFile.statusCode, 404)
    assert.equal(missingFile.payload.error.code, 'not_found')
  } finally {
    await server.close()
  }
})

test('legacy dashboard dry-run of a broken flow returns 422 invalid_flow with diagnostics', async () => {
  const projectRoot = tmpRoot()
  writeProjectFlow(projectRoot, 'broken-flow')
  fs.rmSync(path.join(projectRoot, '.github', 'nax-flows', 'broken-flow', 'prompts', 'one.md'))
  const server = await startDashboardServer({ projectRoot })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const response = await postJson(`${base}/api/workflows/broken-flow/dry-run`, server.token, {})
    assert.equal(response.statusCode, 422)
    assert.equal(response.payload.error.code, 'invalid_flow')
    assert.equal(response.payload.error.details.flowId, 'broken-flow')
    const codes = response.payload.error.details.diagnostics.map((diagnostic) => diagnostic.code)
    assert.deepEqual(codes, ['missing_prompt_file'])
    assert.ok(response.payload.error.details.diagnostics[0].hint)
  } finally {
    await server.close()
  }
})

test('dashboard dry-run requires token and validates options', async () => {
  const server = await startDashboardServer({ projectRoot: process.cwd() })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const missingToken = await postJson(`${base}/api/workflows/review/dry-run`, '', {})
    assert.equal(missingToken.statusCode, 401)
    assert.equal(missingToken.payload.error.code, 'unauthorized')

    const invalidStep = await postJson(`${base}/api/workflows/review/dry-run`, server.token, {
      step: 'missing-step',
    })
    assert.equal(invalidStep.statusCode, 400)
    assert.equal(invalidStep.payload.error.code, 'invalid_step')

    const legacyProviderArray = await postJson(`${base}/api/workflows/review/dry-run`, server.token, {
      agents: ['watson'],
    })
    assert.equal(legacyProviderArray.statusCode, 400)
    assert.equal(legacyProviderArray.payload.error.code, 'invalid_instance_contract')

    const invalidAgent = await postJson(`${base}/api/workflows/review/dry-run`, server.token, {
      agents: [{ agent: 'watson' }],
    })
    assert.equal(invalidAgent.statusCode, 400)
    assert.equal(invalidAgent.payload.error.code, 'unsupported_agent')

    const invalidStepAgent = await postJson(`${base}/api/workflows/review/dry-run`, server.token, {
      stepAgents: {
        synthesize: [{ agent: 'claude' }],
      },
    })
    assert.equal(invalidStepAgent.statusCode, 400)
    assert.equal(invalidStepAgent.payload.error.code, 'invalid_step_agent')

    const githubPinned = await postJson(`${base}/api/workflows/review/dry-run`, server.token, {
      transport: 'github',
      agents: [{ agent: 'codex', model: 'gpt-5.6-sol', effort: 'high' }],
    })
    assert.equal(githubPinned.statusCode, 400)
    assert.equal(githubPinned.payload.error.code, 'github_transport_unsupported')

    const legacyModelMap = await postJson(`${base}/api/workflows/review/dry-run`, server.token, {
      models: { codex: 'gpt-5.6-sol' },
    })
    assert.equal(legacyModelMap.statusCode, 400)
    assert.equal(legacyModelMap.payload.error.code, 'invalid_instance_contract')
  } finally {
    await server.close()
  }
})

test('dashboard dry-run returns preview output without writing artifacts', async () => {
  const projectRoot = tmpRoot()
  const server = await startDashboardServer({ projectRoot })
  try {
    const response = await postJson(`http://127.0.0.1:${server.port}/api/workflows/review/dry-run`, server.token, {
      transport: 'netlify-api',
      branch: 'master',
      stepAgents: {
        review: [{ agent: 'claude' }, { agent: 'codex' }],
        'cross-review': [{ agent: 'antigravity' }],
        synthesize: [{ agent: 'codex' }],
      },
    })
    assert.equal(response.statusCode, 200, response.payload?.dryRun?.stderr || response.payload?.error?.message)
    assert.equal(response.payload.workflow.id, 'review')
    assert.equal(response.payload.dryRun.status, 'completed')
    assert.equal(response.payload.dryRun.exitCode, 0)
    assert.match(response.payload.dryRun.stdout, /Multi step agent workflow: "Review"/)
    assert.match(response.payload.dryRun.stdout, /Dry run only/)
    assert.deepEqual(response.payload.dryRun.command.slice(-6), [
      '--step-agents',
      'review=claude,codex',
      '--step-agents',
      'cross-review=antigravity',
      '--step-agents',
      'synthesize=codex',
    ])
    assert.equal(fs.existsSync(path.join(projectRoot, '.nax')), false)
  } finally {
    await server.close()
  }
})

test('dashboard tail streams dry-run output to the server console', async () => {
  const projectRoot = tmpRoot()
  const server = await startDashboardServer({ projectRoot, tail: true })
  const originalLog = console.log
  const lines = []
  console.log = (...args) => {
    lines.push(args.map(String).join(' '))
  }
  try {
    const response = await postJson(`http://127.0.0.1:${server.port}/api/workflows/review/dry-run`, server.token, {
      transport: 'netlify-api',
      branch: 'master',
    })
    assert.equal(response.statusCode, 200, response.payload?.dryRun?.stderr || response.payload?.error?.message)
    assert.match(lines.join('\n'), /Multi step agent workflow: "Review"/)
    assert.match(response.payload.dryRun.stdout, /Multi step agent workflow: "Review"/)
  } finally {
    console.log = originalLog
    await server.close()
  }
})

test('dashboard real-run endpoint starts a tracked process and replays events', async () => {
  const projectRoot = tmpRoot()
  const durableRunId = '2026-06-25T20-12-41-929Z-review'
  /** @type {Array<() => void>} */
  const cancelCallbacks = []
  /** @type {Record<string, unknown>} */
  let launchedOptions = {}
  const server = await startDashboardServer({
    projectRoot,
    defaultRunOptions: {
      siteId: 'runner-site',
      netlifySiteId: 'runner-site',
      filter: 'frontend-app',
    },
    runWorkflowChild: ({ flowId, eventSink, options }) => {
      launchedOptions = options
      /** @type {(result: Record<string, unknown>) => void} */
      let resolveRun = () => {}
      const promise = new Promise((resolve) => {
        resolveRun = resolve
      })
      eventSink({
        type: 'started',
        command: ['nax', 'run', flowId],
      })
      setTimeout(() => {
        eventSink({
          type: 'runner_event',
          event: {
            type: 'workflow_started',
            runId: durableRunId,
            flowId,
            status: 'running',
          },
        })
      }, 5)
      cancelCallbacks.push(() => resolveRun({
        status: 'cancelled',
        command: ['nax', 'run', flowId],
        startedAt: '2026-06-25T20:12:34.601Z',
        exitedAt: '2026-06-25T20:12:35.000Z',
        durationMs: 399,
        exitCode: null,
        signal: 'SIGTERM',
        stdout: `Run ${durableRunId}\n`,
        stderr: '',
        stdoutDropped: 0,
        stderrDropped: 0,
      }))
      return {
        command: ['nax', 'run', flowId],
        cancel: () => {
          const callback = cancelCallbacks.shift()
          if (callback) callback()
          return true
        },
        promise,
      }
    },
  })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const unauthorized = await postJson(`${base}/api/workflows/review/runs`, '', {
      transport: 'auto',
    })
    assert.equal(unauthorized.statusCode, 401)

    const started = await postJson(`${base}/api/workflows/review/runs`, server.token, {
      transport: 'auto',
      branch: 'master',
      agents: [{ agent: 'codex' }],
    })
    assert.equal(started.statusCode, 202)
    assert.equal(started.payload.workflow.id, 'review')
    assert.equal(started.payload.run.status, 'running')
    assert.equal(started.payload.run.id, durableRunId)
    assert.equal(started.payload.run.id, started.payload.run.runId)
    assert.doesNotMatch(started.payload.run.id, /^pending-/)
    assert.equal(started.payload.run.command[0], 'nax')
    assert.notEqual(started.payload.run.command[0], process.execPath)
    assert.equal(launchedOptions.siteId, 'runner-site')
    assert.equal(launchedOptions.netlifySiteId, 'runner-site')
    assert.equal(launchedOptions.filter, 'frontend-app')

    await sleep(500)
    const detail = await requestJson(`${base}/api/runs/${encodeURIComponent(started.payload.run.id)}`, { token: server.token })
    assert.equal(detail.statusCode, 200)
    assert.ok(['running', 'failed', 'completed', 'cancelled'].includes(detail.payload.run.status))

    const events = await requestJson(`${base}/api/runs/${encodeURIComponent(started.payload.run.id)}/events.json`, { token: server.token })
    assert.equal(events.statusCode, 200)
    assert.equal(events.payload.events[0].type, 'started')

    const cancel = await postJson(`${base}/api/runs/${encodeURIComponent(started.payload.run.id)}/cancel`, server.token, {})
    assert.equal(cancel.statusCode, 200)
    assert.equal(typeof cancel.payload.cancelled, 'boolean')
  } finally {
    await server.close()
  }
})

test('dashboard real-run endpoint does not expose pending run ids while waiting for durable state', async () => {
  const projectRoot = tmpRoot()
  /** @type {Array<() => void>} */
  const cancelCallbacks = []
  /** @type {() => void} */
  let resolveChildStarted = () => {}
  const childStarted = new Promise((resolve) => {
    resolveChildStarted = () => resolve(undefined)
  })
  const server = await startDashboardServer({
    projectRoot,
    runWorkflowChild: ({ flowId, eventSink }) => {
      /** @type {(result: Record<string, unknown>) => void} */
      let resolveRun = () => {}
      const promise = new Promise((resolve) => {
        resolveRun = resolve
      })
      eventSink({
        type: 'started',
        command: ['nax', 'run', flowId],
      })
      resolveChildStarted()
      cancelCallbacks.push(() => resolveRun({
        status: 'cancelled',
        command: ['nax', 'run', flowId],
        startedAt: '2026-06-25T20:12:34.601Z',
        exitedAt: '2026-06-25T20:12:35.000Z',
        durationMs: 399,
        exitCode: null,
        signal: 'SIGTERM',
        stdout: '',
        stderr: '',
        stdoutDropped: 0,
        stderrDropped: 0,
      }))
      return {
        command: ['nax', 'run', flowId],
        cancel: () => {
          const callback = cancelCallbacks.shift()
          if (callback) callback()
          return true
        },
        promise,
      }
    },
  })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const pendingStart = postJson(`${base}/api/workflows/review/runs`, server.token, {
      transport: 'auto',
      branch: 'master',
      agents: [{ agent: 'codex' }],
    })
    await childStarted
    const runs = await requestJson(`${base}/api/runs?limit=50`, { token: server.token })
    assert.equal(runs.statusCode, 200)
    assert.deepEqual(runs.payload.runs, [])
    const callback = cancelCallbacks.shift()
    if (callback) callback()
    const started = await pendingStart
    assert.equal(started.statusCode, 500)
  } finally {
    await server.close()
  }
})

test('dashboard cancel endpoint stops durable workflow runners without a live run', async () => {
  const projectRoot = tmpRoot()
  const runId = 'fixture-durable-cancel'
  const dir = path.join(projectRoot, '.nax', 'workflows', runId)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'workflow.json'), JSON.stringify({
    schemaVersion: 1,
    runId,
    flowId: 'review',
    flowTitle: 'Review',
    projectRoot,
    status: 'running',
    transport: 'netlify-api',
    branch: 'main',
    target: {
      branch: 'main',
      sha: '0123456789abcdef0123456789abcdef01234567',
      sourceType: 'explicit-branch',
      verified: true,
      caveats: [],
    },
    options: {
      branch: 'main',
      transport: 'netlify-api',
    },
    createdAt: '2026-06-21T00:00:00.000Z',
    updatedAt: '2026-06-21T00:01:00.000Z',
    dir,
    flow: {
      id: 'review',
      title: 'Review',
      steps: [
        { id: 'review', title: 'Review', agents: ['claude', 'antigravity', 'codex'], submit: 'new-run' },
      ],
    },
    steps: [{
      id: 'review',
      title: 'Review',
      status: 'running',
      agents: ['claude', 'antigravity', 'codex'],
      runs: [
        { agent: 'claude', status: 'pending' },
        { agent: 'antigravity', status: 'submitted', runnerId: '' },
        { agent: 'codex', status: 'completed', runnerId: 'runner-codex' },
        { agent: 'claude-followup', status: 'submitted', runnerId: 'runner-source', existingRunnerId: 'runner-source' },
      ],
    }],
  }, null, 2))
  fs.writeFileSync(path.join(dir, 'events.jsonl'), [
    JSON.stringify({
      schemaVersion: 1,
      seq: 1,
      eventId: `${runId}:1`,
      type: 'agent_status',
      at: '2026-06-21T00:00:30.000Z',
      runId,
      flowId: 'review',
      flowTitle: 'Review',
      projectRoot,
      transport: 'netlify-api',
      branch: 'main',
      stepId: 'review',
      stepTitle: 'Review',
      agent: 'antigravity',
      status: 'submitted',
      runnerId: 'runner-antigravity',
      sessionId: '',
      links: {
        agentRunUrl: 'https://app.netlify.com/projects/example/agent-runs/runner-antigravity',
        sessionUrl: 'https://app.netlify.com/projects/example/agent-runs/runner-antigravity',
      },
      submittedAfterSeconds: 11,
    }),
    '',
  ].join('\n'))

  const stopped = []
  const server = await startDashboardServer({
    projectRoot,
    cancelStopRun: async ({ runnerId }) => {
      stopped.push(runnerId)
      return { stopped: true, error: '' }
    },
  })
  try {
    const response = await postJson(`http://127.0.0.1:${server.port}/api/runs/${runId}/cancel`, server.token, {})
    assert.equal(response.statusCode, 200, response.payload?.error?.message)
    assert.equal(response.payload.cancelled, true)
    assert.equal(response.payload.remoteStopped, 1)
    assert.equal(response.payload.remoteStopAttempted, 1)
    assert.deepEqual(stopped, ['runner-antigravity'])

    const state = JSON.parse(fs.readFileSync(path.join(dir, 'workflow.json'), 'utf8'))
    assert.equal(state.status, 'cancelled')
    assert.equal(state.steps[0].status, 'cancelled')
    assert.deepEqual(state.steps[0].runs.map((run) => run.status), ['cancelled', 'cancelled', 'completed', 'cancelled'])
    assert.equal(state.steps[0].runs[1].runnerId, 'runner-antigravity')
    assert.equal(state.steps[0].runs[1].submittedAfterSeconds, 11)
    assert.deepEqual(state.remoteCancel.runnerIds, ['runner-antigravity'])
    assert.deepEqual(state.remoteCancel.stopped, ['runner-antigravity'])

    const eventTypes = fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line).type)
    assert.deepEqual(eventTypes.slice(-2), ['remote_cancel_requested', 'workflow_cancelled'])
  } finally {
    await server.close()
  }
})

test('dashboard agent cancel endpoint stops only the selected workflow runner', async () => {
  const projectRoot = tmpRoot()
  const runId = 'fixture-agent-cancel'
  const dir = path.join(projectRoot, '.nax', 'workflows', runId)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'workflow.json'), JSON.stringify({
    schemaVersion: 1,
    runId,
    flowId: 'review',
    flowTitle: 'Review',
    projectRoot,
    status: 'running',
    transport: 'netlify-api',
    branch: 'main',
    options: { branch: 'main', transport: 'netlify-api' },
    createdAt: '2026-06-21T00:00:00.000Z',
    updatedAt: '2026-06-21T00:01:00.000Z',
    dir,
    steps: [{
      id: 'review',
      title: 'Review',
      status: 'running',
      runs: [
        {
          agent: 'claude',
          instanceId: 'claude:claude-opus-5:auto',
          status: 'submitted',
          runnerId: 'runner-claude',
          sessionId: 'session-claude',
        },
        {
          agent: 'antigravity',
          instanceId: 'antigravity:gemini-3.1-pro:auto',
          status: 'running',
          runnerId: 'runner-antigravity',
          sessionId: 'session-antigravity',
        },
      ],
    }],
  }, null, 2))

  const stopped = []
  const server = await startDashboardServer({
    projectRoot,
    cancelStopRun: async ({ runnerId }) => {
      stopped.push(runnerId)
      return { stopped: true, error: '' }
    },
  })
  try {
    const response = await postJson(
      `http://127.0.0.1:${server.port}/api/runs/${runId}/agents/cancel`,
      server.token,
      {
        stepId: 'review',
        instanceId: 'antigravity:gemini-3.1-pro:auto',
        agent: 'antigravity',
        runnerId: 'runner-antigravity',
      },
    )
    assert.equal(response.statusCode, 200, response.payload?.error?.message)
    assert.equal(response.payload.cancelled, true)
    assert.equal(response.payload.instanceId, 'antigravity:gemini-3.1-pro:auto')
    assert.equal(response.payload.remoteStopped, true)
    assert.deepEqual(stopped, ['runner-antigravity'])

    const state = JSON.parse(fs.readFileSync(path.join(dir, 'workflow.json'), 'utf8'))
    assert.equal(state.status, 'running')
    assert.equal(state.steps[0].status, 'running')
    assert.deepEqual(state.steps[0].runs.map((run) => run.status), ['submitted', 'cancelled'])
  } finally {
    await server.close()
  }
})

test('dashboard runs API reads durable workflow state from .nax', async () => {
  const projectRoot = tmpRoot()
  const flowDir = path.join(projectRoot, '.github', 'nax-flows', 'review')
  fs.mkdirSync(path.join(flowDir, 'prompts'), { recursive: true })
  fs.writeFileSync(path.join(flowDir, 'flow.yml'), [
    'id: review',
    'title: Review',
    'description: Project-local dashboard flow',
    'defaults:',
    '  agents: [claude, antigravity, codex]',
    'steps:',
    '  - id: review',
    '    title: Review',
    '    prompt: prompts/review.md',
    '    agents: [claude, antigravity, codex]',
    '',
  ].join('\n'))
  fs.writeFileSync(path.join(flowDir, 'prompts', 'review.md'), '---\ntitle: Review\n---\n\nPrompt\n')
  const runId = 'fixture-run'
  const dir = path.join(projectRoot, '.nax', 'workflows', runId)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'workflow.json'), JSON.stringify({
    schemaVersion: 1,
    runId,
    flowId: 'review',
    flowTitle: 'Review',
    status: 'completed',
    transport: 'netlify-api',
    branch: 'main',
    target: {
      branch: 'main',
      ref: 'origin/main',
      sha: '0123456789abcdef0123456789abcdef01234567',
      sourceType: 'current-branch',
      verified: true,
      caveats: [],
    },
    options: {
      branch: 'main',
      transport: 'netlify-api',
      stepAgents: {
        review: ['codex'],
      },
    },
    createdAt: '2026-06-19T00:00:00.000Z',
    updatedAt: '2026-06-19T00:01:00.000Z',
    dir,
    flow: {
      id: 'review',
      title: 'Review',
      steps: [
        { id: 'review', title: 'Review', agents: ['codex'], submit: 'new-run' },
      ],
    },
    steps: [{
      id: 'review',
      title: 'Review',
      status: 'completed',
      agents: ['codex'],
      runs: [{ agent: 'codex', status: 'completed', runnerId: 'runner-1', sessionId: 'session-1' }],
    }],
  }, null, 2))
  const artifactsDir = path.join(dir, 'artifacts')
  const stepDir = path.join(artifactsDir, 'steps', '01-review')
  const runnerDir = path.join(stepDir, 'agent-runners')
  const externalRunnerDir = path.join(projectRoot, '.nax', 'agent-runners', 'runner-1')
  const externalSessionDir = path.join(projectRoot, '.nax', 'agent-sessions', 'session-1')
  fs.mkdirSync(runnerDir, { recursive: true })
  fs.mkdirSync(externalRunnerDir, { recursive: true })
  fs.mkdirSync(externalSessionDir, { recursive: true })
  fs.writeFileSync(path.join(artifactsDir, 'summary.md'), '# Review summary\n\nFinal workflow summary.\n')
  fs.writeFileSync(path.join(stepDir, 'step.json'), JSON.stringify({
    id: 'review',
    title: 'Review',
    status: 'completed',
  }, null, 2))
  fs.writeFileSync(path.join(stepDir, 'summary.md'), '# Review\n\nStep summary.\n')
  fs.writeFileSync(path.join(runnerDir, 'codex.json'), JSON.stringify({
    agent: 'codex',
    status: 'completed',
    runnerId: 'runner-1',
    sessionId: 'session-1',
    links: {
      sessionUrl: 'https://example.test/session-1',
    },
  }, null, 2))
  fs.writeFileSync(path.join(runnerDir, 'codex.md'), '# Codex result\n\nFinal result text.\n')
  fs.writeFileSync(path.join(runnerDir, 'codex.attempt-1.md'), '# Codex attempt\n\nAttempt text.\n')
  fs.writeFileSync(path.join(externalRunnerDir, 'summary.md'), '# Runner summary\n\nRunner text.\n')
  fs.writeFileSync(path.join(externalSessionDir, 'summary.md'), '# Session summary\n\nSession text.\n')

  const server = await startDashboardServer({ projectRoot })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const runs = await requestJson(`${base}/api/runs`, { token: server.token })
    assert.equal(runs.statusCode, 200)
    assert.equal(runs.payload.durable, undefined)
    assert.equal(runs.payload.active, undefined)
    assert.equal(runs.payload.runs.some((run) => run.runId === runId), true)
    assert.equal(runs.payload.runs.find((run) => run.runId === runId)?.target.branch, 'main')
    assert.equal(runs.payload.pagination.limit, 50)
    assert.equal(runs.payload.pagination.offset, 0)
    assert.equal(runs.payload.pagination.total, 1)
    assert.equal(runs.payload.pagination.hasMore, false)

    const detail = await requestJson(`${base}/api/runs/${runId}`, { token: server.token })
    assert.equal(detail.statusCode, 200)
    assert.equal(detail.payload.run.runId, runId)
    assert.equal(detail.payload.run.status, 'completed')
    assert.equal(detail.payload.run.target.verified, true)

    const details = await requestJson(`${base}/api/runs/${runId}/details`, { token: server.token })
    assert.equal(details.statusCode, 200)
    assert.equal(details.payload.run.runId, runId)
    assert.match(details.payload.details.summaryMarkdown, /Review summary/)
    assert.equal(details.payload.details.summaryAbsolutePath, path.join(artifactsDir, 'summary.md'))
    assert.match(details.payload.details.finalMarkdown, /Final result text/)
    assert.equal(details.payload.details.sections.some((section) => section.kind === 'session' && section.agent === 'codex'), true)
    assert.equal(
      details.payload.details.sections.find((section) => section.kind === 'session' && section.agent === 'codex')?.absolutePath,
      path.join(runnerDir, 'codex.md'),
    )
    assert.equal(
      details.payload.details.sections.find((section) => section.kind === 'session' && section.agent === 'codex')?.promptMarkdown,
      'Prompt',
    )
    assert.equal(details.payload.details.followupTargets[0].kind, 'step-summary')
    assert.equal(details.payload.details.followupTargets[0].isDefault, true)
    assert.equal(details.payload.details.followupTargets[0].stepNumber, 1)
    assert.equal(details.payload.details.followupTargets[0].label, 'Step 1: Review step summary')
    assert.equal(details.payload.details.followupTargets[0].absolutePath, path.join(stepDir, 'summary.md'))
    assert.ok(details.payload.details.followupTargets.some((target) => (
      target.kind === 'agent-result' &&
      target.runnerId === 'runner-1' &&
      target.sessionId === 'session-1' &&
      target.defaultMode === 'follow-up-thread'
    )))
    assert.ok(details.payload.details.followupTargets.some((target) => target.kind === 'runner-summary'))
    assert.ok(details.payload.details.followupTargets.some((target) => target.kind === 'session-result'))
    const defaultArtifacts = details.payload.details.followupArtifacts.filter((artifact) => artifact.defaultSelected)
    assert.equal(defaultArtifacts.length, 1)
    assert.equal(defaultArtifacts[0].kind, 'workflow-summary')
    assert.equal(defaultArtifacts[0].label, 'Workflow summary')
    assert.equal(defaultArtifacts[0].stepNumber, 0)
    assert.equal(defaultArtifacts[0].absolutePath, path.join(artifactsDir, 'summary.md'))
    assert.ok(details.payload.details.followupArtifacts.some((artifact) => (
      artifact.kind === 'metadata-json' &&
      artifact.advanced === true &&
      artifact.absolutePath === path.join(runnerDir, 'codex.json')
    )))
    assert.ok(details.payload.details.followupArtifacts.some((artifact) => (
      artifact.kind === 'attempt-markdown' &&
      artifact.advanced === true &&
      artifact.absolutePath === path.join(runnerDir, 'codex.attempt-1.md')
    )))

    const graph = await requestJson(`${base}/api/runs/${runId}/graph`, { token: server.token })
    assert.equal(graph.statusCode, 200)
    assert.equal(graph.payload.run.runId, runId)
    assert.deepEqual(graph.payload.run.options.stepAgents, {
      review: [{ agent: 'codex', id: 'codex:auto:auto', resolvedFrom: 'open' }],
    })
    assert.equal(graph.payload.run.options.target.branch, 'main')
    assert.equal(graph.payload.workflow.id, 'review')
    assert.equal(graph.payload.graph.metadata.hasRunState, true)
    assert.deepEqual(graph.payload.graph.nodes[0].data.agents, ['claude', 'antigravity', 'codex'])
    assert.deepEqual(graph.payload.graph.nodes[0].data.selectedAgents, [{
      agent: 'codex',
      id: 'codex:auto:auto',
      resolvedFrom: 'open',
      status: 'completed',
    }])
  } finally {
    await server.close()
  }
})

test('dashboard runs API paginates durable workflow state with opaque cursors', async () => {
  const projectRoot = tmpRoot()
  const newest = writeFollowupRunFixture(projectRoot, 'newest-run')
  const middle = writeFollowupRunFixture(projectRoot, 'middle-run')
  const oldest = writeFollowupRunFixture(projectRoot, 'oldest-run')
  setWorkflowMtime(newest.dir, '2026-06-19T00:03:00.000Z')
  setWorkflowMtime(middle.dir, '2026-06-19T00:02:00.000Z')
  setWorkflowMtime(oldest.dir, '2026-06-19T00:01:00.000Z')

  const server = await startDashboardServer({ projectRoot })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const first = await requestJson(`${base}/api/runs?limit=1`, { token: server.token })
    assert.equal(first.statusCode, 200)
    assert.deepEqual(first.payload.runs.map((run) => run.runId), ['newest-run'])
    assert.equal(first.payload.pagination.limit, 1)
    assert.equal(first.payload.pagination.offset, 0)
    assert.equal(first.payload.pagination.total, 3)
    assert.equal(first.payload.pagination.hasMore, true)
    assert.equal(typeof first.payload.pagination.nextCursor, 'string')

    const second = await requestJson(`${base}/api/runs?limit=1&cursor=${encodeURIComponent(first.payload.pagination.nextCursor)}`, { token: server.token })
    assert.equal(second.statusCode, 200)
    assert.deepEqual(second.payload.runs.map((run) => run.runId), ['middle-run'])
    assert.equal(second.payload.pagination.offset, 1)
    assert.equal(second.payload.pagination.hasMore, true)

    const clamped = await requestJson(`${base}/api/runs?limit=999`, { token: server.token })
    assert.equal(clamped.statusCode, 200)
    assert.equal(clamped.payload.pagination.limit, 200)
    assert.equal(clamped.payload.pagination.hasMore, false)

    const invalid = await requestJson(`${base}/api/runs?cursor=not-a-cursor`, { token: server.token })
    assert.equal(invalid.statusCode, 400)
    assert.equal(invalid.payload.error.code, 'invalid_cursor')
  } finally {
    await server.close()
  }
})

test('dashboard standalone agent endpoint submits and persists exact model and effort', async () => {
  const projectRoot = tmpRoot()
  const submissions = []
  const server = await startDashboardServer({
    projectRoot,
    followupSubmitRun: async ({ run, branch }) => {
      submissions.push({ run, branch })
      return {
        ...run,
        status: 'submitted',
        runnerId: 'runner-standalone',
        sessionId: 'session-standalone',
        createdAt: '2026-08-06T12:00:00.000Z',
        updatedAt: '2026-08-06T12:00:00.000Z',
      }
    },
  })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const request = {
      prompt: 'Audit the services directory.',
      agent: 'opencode',
      models: { opencode: 'deepseek/deepseek-v4-pro' },
      efforts: { opencode: 'max' },
      branch: 'main',
      transport: 'netlify-api',
    }
    const anonymous = await postJson(`${base}/api/agent-runs`, '', request)
    assert.equal(anonymous.statusCode, 401)

    const started = await postJson(`${base}/api/agent-runs`, server.token, request)
    assert.equal(started.statusCode, 202)
    assert.equal(submissions.length, 1)
    assert.equal(submissions[0].branch, 'main')
    assert.equal(submissions[0].run.agent, 'opencode')
    assert.equal(submissions[0].run.model, 'deepseek/deepseek-v4-pro')
    assert.equal(submissions[0].run.effort, 'xhigh')
    assert.equal(started.payload.submission.model, 'deepseek/deepseek-v4-pro')
    assert.equal(started.payload.submission.effort, 'xhigh')
    assert.equal(started.payload.run.flowId, 'agent-run')
    assert.equal(started.payload.run.steps[0].runs[0].model, 'deepseek/deepseek-v4-pro')
    assert.equal(started.payload.run.steps[0].runs[0].effort, 'xhigh')

    const runId = started.payload.run.runId
    const graph = await requestJson(`${base}/api/runs/${runId}/graph`, { token: server.token })
    assert.equal(graph.statusCode, 200)
    assert.deepEqual(graph.payload.run.options.agents, [{
      agent: 'opencode',
      model: 'deepseek/deepseek-v4-pro',
      effort: 'xhigh',
      id: 'opencode:deepseek/deepseek-v4-pro:xhigh',
      resolvedFrom: 'pinned',
    }])
    assert.equal(graph.payload.graph.nodes[0].data.runs[0].model, 'deepseek/deepseek-v4-pro')
    assert.equal(graph.payload.graph.nodes[0].data.runs[0].effort, 'xhigh')
  } finally {
    await server.close()
  }
})

test('dashboard follow-up endpoint validates auth, prompt, artifact IDs, and run ID', async () => {
  const projectRoot = tmpRoot()
  const { runId } = writeFollowupRunFixture(projectRoot)
  const server = await startDashboardServer({
    projectRoot,
    followupSubmitRun: async ({ run }) => ({ ...run, status: 'submitted', runnerId: run.existingRunnerId || 'runner-new', sessionId: 'session-new' }),
  })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const unauthorized = await postJson(`${base}/api/runs/${runId}/followups`, '', {
      prompt: 'Fix this.',
    })
    assert.equal(unauthorized.statusCode, 401)
    assert.equal(unauthorized.payload.error.code, 'unauthorized')

    const unknown = await postJson(`${base}/api/runs/missing-run/followups`, server.token, {
      prompt: 'Fix this.',
    })
    assert.equal(unknown.statusCode, 404)

    const emptyPrompt = await postJson(`${base}/api/runs/${runId}/followups`, server.token, {
      prompt: '   ',
    })
    assert.equal(emptyPrompt.statusCode, 400)
    assert.equal(emptyPrompt.payload.error.code, 'missing_prompt')

    const invalidArtifact = await postJson(`${base}/api/runs/${runId}/followups`, server.token, {
      prompt: 'Fix this.',
      artifacts: [{ id: 'missing-artifact', kind: 'step-summary' }],
    })
    assert.equal(invalidArtifact.statusCode, 400)
    assert.equal(invalidArtifact.payload.error.code, 'unknown_artifact')
  } finally {
    await server.close()
  }
})

test('dashboard persists MCP follow-up idempotency across process restarts', async () => {
  const projectRoot = tmpRoot()
  const { runId } = writeFollowupRunFixture(projectRoot)
  const agentRunId = controlPlaneAgentRunId(runId, 'review', {
    agent: 'codex', runnerId: 'runner-1', sessionId: 'session-1',
  }, 0)
  const request = {
    prompt: 'Verify the proposed fix.',
    mode: 'follow-up-thread',
    targetId: 'agent-result:review:runner-1:session-1:codex',
    agents: ['codex'],
    requestId: 'request_followup_durable',
    agentRunId,
    artifactIds: [],
    instances: [{ agent: 'codex' }],
  }
  let submissions = 0
  const options = {
    projectRoot,
    followupSubmitRun: async ({ run }) => {
      submissions += 1
      return { ...run, status: 'submitted', runnerId: run.existingRunnerId || 'runner-new', sessionId: 'session-followup' }
    },
  }

  const firstServer = await startDashboardServer(options)
  let first
  try {
    first = await postJson(`http://127.0.0.1:${firstServer.port}/api/runs/${runId}/followups`, firstServer.token, request)
    assert.equal(first.statusCode, 202, first.payload?.error?.message)
    assert.equal(first.payload.followup.replayed, false)
    assert.equal(submissions, 1)
  } finally {
    await firstServer.close()
  }

  const restartedServer = await startDashboardServer(options)
  try {
    const replay = await postJson(`http://127.0.0.1:${restartedServer.port}/api/runs/${runId}/followups`, restartedServer.token, request)
    assert.equal(replay.statusCode, 202, replay.payload?.error?.message)
    assert.equal(replay.payload.followup.replayed, true)
    assert.deepEqual(replay.payload.followup.submissions, first.payload.followup.submissions)
    assert.equal(submissions, 1)

    const conflict = await postJson(`http://127.0.0.1:${restartedServer.port}/api/runs/${runId}/followups`, restartedServer.token, { ...request, prompt: 'Changed intent.' })
    assert.equal(conflict.statusCode, 409)
    assert.equal(conflict.payload.error.code, 'idempotency_conflict')
    assert.equal(submissions, 1)
  } finally {
    await restartedServer.close()
  }
})

test('dashboard persists MCP retry idempotency across target replacement and restart', async () => {
  const projectRoot = tmpRoot()
  const { runId, dir } = writeFollowupRunFixture(projectRoot, 'fixture-retry-run')
  const workflowPath = path.join(dir, 'workflow.json')
  const workflow = JSON.parse(fs.readFileSync(workflowPath, 'utf8'))
  workflow.status = 'running'
  workflow.steps[0].status = 'running'
  workflow.steps[0].runs[0] = {
    ...workflow.steps[0].runs[0],
    status: 'failed',
    promptText: 'Review this repository.',
    resultText: 'Previous failure.',
  }
  fs.writeFileSync(workflowPath, JSON.stringify(workflow, null, 2))
  const agentRunId = controlPlaneAgentRunId(runId, 'review', workflow.steps[0].runs[0], 0)
  const request = { requestId: 'request_retry_durable', agentRunId }
  let submissions = 0
  const options = {
    projectRoot,
    env: { ...process.env, NETLIFY_SITE_ID: 'fixture-site-id' },
    retrySubmitRun: async ({ run }) => {
      submissions += 1
      return { ...run, status: 'submitted', runnerId: 'runner-replacement', sessionId: 'session-replacement' }
    },
  }

  const firstServer = await startDashboardServer(options)
  let first
  try {
    first = await postJson(`http://127.0.0.1:${firstServer.port}/api/runs/${runId}/retry`, firstServer.token, request)
    assert.equal(first.statusCode, 202, first.payload?.error?.message)
    assert.equal(first.payload.replayed, false)
    assert.equal(first.payload.runnerId, 'runner-replacement')
    assert.equal(submissions, 1)
  } finally {
    await firstServer.close()
  }

  const restartedServer = await startDashboardServer(options)
  try {
    const replay = await postJson(`http://127.0.0.1:${restartedServer.port}/api/runs/${runId}/retry`, restartedServer.token, request)
    assert.equal(replay.statusCode, 202, replay.payload?.error?.message)
    assert.equal(replay.payload.replayed, true)
    assert.equal(replay.payload.runnerId, first.payload.runnerId)
    assert.equal(submissions, 1)
  } finally {
    await restartedServer.close()
  }
})

test('dashboard follow-up endpoint submits matching runner and fresh additional agents', async () => {
  const projectRoot = tmpRoot()
  const { runId } = writeFollowupRunFixture(projectRoot)
  const submissions = []
  const stopped = []
  const server = await startDashboardServer({
    projectRoot,
    siteName: 'netlify-agent-executor',
    followupSubmitRun: async ({ run }) => {
      submissions.push({ ...run })
      return {
        ...run,
        status: 'submitted',
        runnerId: run.existingRunnerId || `runner-${run.agent}`,
        sessionId: run.existingRunnerId ? `session-${run.agent}-followup` : `session-${run.agent}`,
      }
    },
    followupStopRun: async ({ runnerId }) => {
      stopped.push(runnerId)
      return { stopped: true, error: '', commandError: false }
    },
    followupSyncRunner: ({ runner }) => {
      const runnerId = runner.runnerId
      return {
        sessions: [{
          sessionId: runnerId === 'runner-antigravity' ? 'session-antigravity' : 'session-codex-followup',
          runnerId,
          status: 'submitted',
          resultText: '',
        }],
      }
    },
  })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const response = await postJson(`${base}/api/runs/${runId}/followups`, server.token, {
      prompt: 'Verify the proposed fix and explain any risk.',
      mode: 'follow-up-thread',
      targetId: 'agent-result:review:runner-1:session-1:codex',
      agents: ['codex', 'antigravity'],
    })

    assert.equal(response.statusCode, 202, response.payload?.error?.message)
    assert.equal(response.payload.followup.status, 'submitted')
    assert.equal(response.payload.followup.sourceWorkflowRunId, runId)
    assert.equal(response.payload.followup.context.artifactCount, 1)
    assert.equal(response.payload.followup.context.delivery, 'sdk')
    assert.deepEqual(response.payload.followup.plan.summary, [
      'Codex: follow-up session',
      'Antigravity: fresh runner',
    ])
    assert.equal(response.payload.followup.submissions.length, 2)
    assert.equal(response.payload.followup.submissions[0].mode, 'continue-runner')
    assert.equal(response.payload.followup.submissions[0].runnerId, 'runner-1')
    assert.equal(response.payload.followup.submissions[0].sessionId, 'session-codex-followup')
    assert.match(response.payload.followup.submissions[0].links.agentRunUrl, /runner-1\?session=session-codex-followup/)
    assert.equal(response.payload.followup.submissions[1].mode, 'fresh-runner')
    assert.equal(response.payload.followup.submissions[1].runnerId, 'runner-antigravity')
    assert.equal(response.payload.followup.sourceWorkflow.runId, runId)
    assert.equal(response.payload.followup.sourceWorkflow.status, 'running')
    assert.equal(response.payload.followup.persistedWorkflow.status, 'running')
    assert.equal(response.payload.followup.persistedWorkflow.flowTitle, 'Follow-up on Review (Antigravity)')

    assert.equal(submissions.length, 2)
    assert.equal(submissions[0].existingRunnerId, 'runner-1')
    assert.equal(submissions[1].existingRunnerId, '')
    assert.match(submissions[0].promptText, /# Follow-up Instructions/)
    assert.match(submissions[0].promptText, /Verify the proposed fix/)
    assert.match(submissions[0].promptText, /# Prior Results Context/)

    const runs = await requestJson(`${base}/api/runs`, { token: server.token })
    assert.equal(runs.payload.runs.some((run) => run.flowTitle === 'Follow-up on Review (Antigravity)'), true)
    const graph = await requestJson(`${base}/api/runs/${runId}/graph`, { token: server.token })
    const followupNode = graph.payload.graph.nodes.find((node) => node.id.startsWith('dashboard-followup-'))
    assert.ok(followupNode)
    assert.equal(followupNode.data.status, 'submitted')
    assert.deepEqual(followupNode.data.runs.map((run) => run.sessionId), ['session-codex-followup', 'session-antigravity'])
    assert.ok(graph.payload.graph.edges.some((edge) => edge.source === 'review' && edge.target === followupNode.id))

    const cancel = await postJson(`${base}/api/runs/${runId}/followups/cancel`, server.token, {
      stepId: followupNode.id,
      agent: 'antigravity',
      runnerId: 'runner-antigravity',
      sessionId: 'session-antigravity',
    })
    assert.equal(cancel.statusCode, 200, cancel.payload?.error?.message)
    assert.equal(cancel.payload.cancelled, true)
    assert.equal(cancel.payload.remoteStopped, true)
    assert.deepEqual(stopped, ['runner-antigravity'])

    const cancelledGraph = await requestJson(`${base}/api/runs/${runId}/graph`, { token: server.token })
    const cancelledNode = cancelledGraph.payload.graph.nodes.find((node) => node.id === followupNode.id)
    assert.equal(cancelledNode.data.status, 'submitted')
    assert.deepEqual(cancelledNode.data.runs.map((run) => run.status), ['submitted', 'cancelled'])
  } finally {
    await server.close()
  }
})

test('dashboard run graph syncs completed remote follow-up sessions', async () => {
  const projectRoot = tmpRoot()
  const { runId, dir } = writeFollowupRunFixture(projectRoot)
  const state = JSON.parse(fs.readFileSync(path.join(dir, 'workflow.json'), 'utf8'))
  appendFollowupRunsToWorkflow({
    runState: state,
    now: new Date('2026-06-20T20:00:00.000Z'),
    target: { id: 'agent-result:review:codex', stepId: 'review', stepTitle: 'Review' },
    source: { id: 'followup-sync' },
    runs: [{
      agent: 'codex',
      status: 'submitted',
      runnerId: 'runner-1',
      sessionId: 'session-followup',
      links: { sessionUrl: 'https://app.netlify.com/projects/site/agent-runs/runner-1?session=session-followup' },
    }],
  })
  const server = await startDashboardServer({
    projectRoot,
    followupSyncRunner: ({ runner }) => {
      assert.equal(runner.runnerId, 'runner-1')
      return {
        sessions: [{
          sessionId: 'session-followup',
          runnerId: 'runner-1',
          status: 'completed',
          resultText: 'Remote follow-up result.',
          updatedAt: '2026-06-20T20:05:00.000Z',
        }],
      }
    },
  })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const graph = await requestJson(`${base}/api/runs/${runId}/graph`, { token: server.token })
    assert.equal(graph.statusCode, 200, graph.payload?.error?.message)
    const followupNode = graph.payload.graph.nodes.find((node) => node.id.startsWith('dashboard-followup-sync'))
    assert.ok(followupNode)
    assert.equal(followupNode.data.status, 'completed')
    assert.equal(followupNode.data.runs[0].status, 'completed')
    assert.equal(followupNode.data.runs[0].resultText, 'Remote follow-up result.')
  } finally {
    await server.close()
  }
})

test('dashboard follow-up endpoint delegates oversized context to SDK delivery', async () => {
  const projectRoot = tmpRoot()
  const authHome = path.join(projectRoot, 'home')
  const cliConfigPath = path.join(authHome, 'Library', 'Preferences', 'netlify', 'config.json')
  fs.mkdirSync(path.dirname(cliConfigPath), { recursive: true })
  fs.writeFileSync(cliConfigPath, JSON.stringify({
    userId: 'test-user',
    users: {
      'test-user': {
        auth: { token: 'test-cli-token' },
      },
    },
  }))
  fs.mkdirSync(path.join(projectRoot, '.netlify'), { recursive: true })
  fs.writeFileSync(path.join(projectRoot, '.netlify', 'state.json'), JSON.stringify({ siteId: 'linked-site-id' }))
  const { runId, dir } = writeFollowupRunFixture(projectRoot)
  fs.writeFileSync(path.join(dir, 'artifacts', 'summary.md'), `# Huge summary\n\n${'prior result detail '.repeat(5000)}\n`)
  const submissions = []
  const blobWrites = []
  const server = await startDashboardServer({
    projectRoot,
    siteName: 'netlify-agent-executor',
    env: {
      HOME: authHome,
      NETLIFY_SITE_ID: '',
      NAX_SAFE_PROMPT_BYTES: '1024',
    },
    followupSetBlob: async (input) => {
      blobWrites.push({ ...input })
      return { status: 'ok' }
    },
    followupSubmitRun: async (input) => {
      const { run } = input
      submissions.push({ ...input, run: { ...run } })
      return {
        ...run,
        status: 'submitted',
        runnerId: run.existingRunnerId || `runner-${run.agent}`,
        sessionId: run.existingRunnerId ? `session-${run.agent}-followup` : `session-${run.agent}`,
      }
    },
  })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const response = await postJson(`${base}/api/runs/${runId}/followups`, server.token, {
      prompt: 'Fix the confirmed security issues.',
      mode: 'follow-up-thread',
      targetId: 'agent-result:review:runner-1:session-1:codex',
      agents: ['codex'],
    })

    assert.equal(response.statusCode, 202, response.payload?.error?.message)
    assert.equal(response.payload.followup.context.delivery, 'sdk')
    assert.equal(blobWrites.length, 0)
    assert.equal(submissions.length, 1)
    assert.equal(submissions[0].siteId, 'linked-site-id')
    assert.equal(submissions[0].env.NETLIFY_AUTH_TOKEN, 'test-cli-token')
    assert.equal(submissions[0].run.inlinePromptText, 'Fix the confirmed security issues.')
    assert.match(submissions[0].run.promptText, /prior result detail/)
    assert.doesNotMatch(submissions[0].run.promptText, /blobs:get/)
  } finally {
    await server.close()
  }
})

test('dashboard events API replays durable event log with since filter', async () => {
  const projectRoot = tmpRoot()
  const runId = 'fixture-events-run'
  const dir = path.join(projectRoot, '.nax', 'workflows', runId)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'workflow.json'), JSON.stringify({
    schemaVersion: 1,
    runId,
    flowId: 'review',
    flowTitle: 'Review',
    status: 'completed',
    transport: 'netlify-api',
    createdAt: '2026-06-19T00:00:00.000Z',
    updatedAt: '2026-06-19T00:01:00.000Z',
    dir,
    flow: { id: 'review', title: 'Review', steps: [] },
    steps: [],
  }, null, 2))
  const logPath = path.join(dir, 'events.jsonl')
  appendEventLog(logPath, { schemaVersion: 1, seq: 1, type: 'workflow_started', runId, flowId: 'review' })
  fs.appendFileSync(logPath, 'not-json\n')
  appendEventLog(logPath, { schemaVersion: 1, seq: 2, type: 'step_started', runId, flowId: 'review', stepId: 'review' })
  appendEventLog(logPath, { schemaVersion: 1, seq: 3, type: 'workflow_completed', runId, flowId: 'review' })

  const server = await startDashboardServer({ projectRoot })
  try {
    const events = await requestText(`http://127.0.0.1:${server.port}/api/runs/${runId}/events?since=1`, { token: server.token })
    assert.equal(events.statusCode, 200)
    assert.doesNotMatch(events.body, /workflow_started/)
    assert.match(events.body, /event: step_started/)
    assert.match(events.body, /event: workflow_completed/)
    assert.match(events.body, /event: runner_event_error/)

    const json = await requestJson(`http://127.0.0.1:${server.port}/api/runs/${runId}/events.json?since=1`, { token: server.token })
    assert.equal(json.statusCode, 200)
    assert.deepEqual(json.payload.events.map((event) => event.seq), [2, 3])
    assert.equal(json.payload.errors.length, 1)
    assert.equal(json.payload.errors[0].code, 'parse_error')
  } finally {
    await server.close()
  }
})

function fakeReq() {
  return Object.assign(new EventEmitter(), { setEncoding() {}, pause() {} })
}

/** @param {unknown} err @returns {{ statusCode?: number, code?: string }} */
function asRequestError(err) {
  return /** @type {{ statusCode?: number, code?: string }} */ (err)
}

test('htmlEscape escapes html metacharacters', () => {
  assert.equal(_private.htmlEscape(`<a>&"'`), '&lt;a&gt;&amp;&quot;&#39;')
})

test('defaultIndexHtml escapes the initial workflow and does not embed the token', () => {
  const html = _private.defaultIndexHtml({ token: 'a&b<c', initialWorkflow: '<script>x</script>' })
  assert.match(html, /&lt;script&gt;x&lt;\/script&gt;/)
  assert.doesNotMatch(html, /<script>x<\/script>/)
  assert.doesNotMatch(html, /a&b<c/)
  assert.doesNotMatch(html, /token=/)
})

test('timingSafeTokenEqual accepts only matching tokens', () => {
  assert.equal(_private.timingSafeTokenEqual('abc', 'abc'), true)
  assert.equal(_private.timingSafeTokenEqual('abc', 'abd'), false)
  assert.equal(_private.timingSafeTokenEqual('', 'abc'), false)
})

test('readJsonBody rejects oversized bodies with a 413 instead of resetting the socket', async () => {
  const req = fakeReq()
  const promise = _private.readJsonBody(req, { maxBytes: 10 })
  req.emit('data', 'x'.repeat(20))
  await assert.rejects(promise, (err) => asRequestError(err).statusCode === 413 && asRequestError(err).code === 'payload_too_large')
})

test('readJsonBody returns a 400 for invalid JSON', async () => {
  const req = fakeReq()
  const promise = _private.readJsonBody(req)
  req.emit('data', 'not json')
  req.emit('end')
  await assert.rejects(promise, (err) => asRequestError(err).statusCode === 400 && asRequestError(err).code === 'invalid_json')
})

test('readJsonBody parses valid JSON and treats an empty body as {}', async () => {
  const reqA = fakeReq()
  const parsed = _private.readJsonBody(reqA)
  reqA.emit('data', '{"a":1}')
  reqA.emit('end')
  assert.deepEqual(await parsed, { a: 1 })

  const reqB = fakeReq()
  const empty = _private.readJsonBody(reqB)
  reqB.emit('end')
  assert.deepEqual(await empty, {})
})

test('appendBounded keeps only the most recent characters and reports dropped count', () => {
  assert.deepEqual(_private.appendBounded('abc', 'de', 10), { text: 'abcde', dropped: 0 })
  assert.deepEqual(_private.appendBounded('abcd', 'efgh', 6), { text: 'cdefgh', dropped: 2 })
})

test('evictFinishedRuns drops the oldest finished runs but keeps running ones', () => {
  const runs = new Map()
  runs.set('r1', { id: 'r1', status: 'completed', exitedAt: '2026-01-01T00:00:01.000Z' })
  runs.set('r2', { id: 'r2', status: 'completed', exitedAt: '2026-01-01T00:00:02.000Z' })
  runs.set('r3', { id: 'r3', status: 'running', exitedAt: '' })
  _private.evictFinishedRuns(runs, 1)
  assert.equal(runs.has('r1'), false)
  assert.equal(runs.has('r2'), true)
  assert.equal(runs.has('r3'), true)
})

test('broadcastEvent drops a client whose write throws and keeps the rest', () => {
  const written = []
  const bad = { write() { throw new Error('EPIPE') }, end() {} }
  const good = { write(text) { written.push(text) }, end() {} }
  const clients = new Set([bad, good])
  _private.broadcastEvent(clients, 'hello')
  assert.equal(clients.has(bad), false)
  assert.equal(clients.has(good), true)
  assert.deepEqual(written, ['hello'])
})

test('registerSseClient de-registers the client on error and on close', () => {
  const run = { clients: new Set() }

  const resError = new EventEmitter()
  _private.registerSseClient(run, new EventEmitter(), resError)
  assert.equal(run.clients.has(resError), true)
  resError.emit('error', new Error('socket'))
  assert.equal(run.clients.has(resError), false)

  const reqClose = new EventEmitter()
  const resClose = new EventEmitter()
  _private.registerSseClient(run, reqClose, resClose)
  assert.equal(run.clients.has(resClose), true)
  reqClose.emit('close')
  assert.equal(run.clients.has(resClose), false)
})

test('shutdownRuns cancels children, clears timers, and ends clients', () => {
  const cancelled = []
  const ended = []
  const timer = setInterval(() => {}, 1000)
  const client = { end() { ended.push(true) } }
  const runs = new Map()
  runs.set('r1', {
    id: 'r1',
    status: 'running',
    stepStatusTimer: timer,
    cancel: () => cancelled.push('r1'),
    clients: new Set([client]),
  })

  _private.shutdownRuns(runs)

  const run = runs.get('r1')
  assert.deepEqual(cancelled, ['r1'])
  assert.equal(run.stepStatusTimer, null)
  assert.deepEqual(ended, [true])
  assert.equal(run.clients.size, 0)
})

test('cancellableWorkflowRunnerIds selects submitted fresh runners only', () => {
  assert.deepEqual(_private.cancellableWorkflowRunnerIds({
    steps: [{
      runs: [
        { runnerId: 'runner-1', status: 'submitted' },
        { runnerId: 'runner-1', status: 'running' },
        { runnerId: 'runner-2', status: 'completed' },
        { runnerId: 'runner-3', status: 'submitted', existingRunnerId: 'source-runner' },
        { runnerId: '', status: 'submitted' },
      ],
    }],
  }), ['runner-1'])
})

test('cancellableWorkflowRunnerIds keeps same-provider instances distinct during event recovery', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nax-instance-cancel-'))
  const logPath = path.join(dir, 'events.jsonl')
  appendEventLog(logPath, {
    type: 'agent_status',
    seq: 1,
    stepId: 'review',
    agent: 'claude',
    instanceId: 'claude:claude-opus-5:auto',
    runnerId: 'runner-opus',
    status: 'running',
  })
  appendEventLog(logPath, {
    type: 'agent_status',
    seq: 2,
    stepId: 'review',
    agent: 'claude',
    instanceId: 'claude:claude-sonnet-4-5:auto',
    runnerId: 'runner-sonnet',
    status: 'running',
  })
  const runState = {
    dir,
    steps: [{
      id: 'review',
      runs: [
        { agent: 'claude', instanceId: 'claude:claude-opus-5:auto', status: 'completed' },
        { agent: 'claude', instanceId: 'claude:claude-sonnet-4-5:auto', status: 'running' },
      ],
    }],
  }

  assert.deepEqual(_private.cancellableWorkflowRunnerIds(runState), ['runner-sonnet'])
  assert.equal(runState.steps[0].runs[0].runnerId, 'runner-opus')
  assert.equal(runState.steps[0].runs[1].runnerId, 'runner-sonnet')
})

test('stopWorkflowRunners stops cancellable workflow runners and reports warnings', async () => {
  const calls = []
  const result = await _private.stopWorkflowRunners({
    projectRoot: '/tmp/project',
    env: { NETLIFY_AUTH_TOKEN: 'token' },
    runState: {
      steps: [{
        runs: [
          { runnerId: 'runner-ok', status: 'submitted' },
          { runnerId: 'runner-fail', status: 'running' },
        ],
      }],
    },
    stopRun: async ({ runnerId }) => {
      calls.push(runnerId)
      return runnerId === 'runner-ok'
        ? { stopped: true, accepted: true, error: '', commandError: false }
        : { stopped: false, accepted: false, error: 'nope', commandError: false }
    },
  })

  assert.deepEqual(calls, ['runner-ok', 'runner-fail'])
  assert.deepEqual(result.stopped, ['runner-ok'])
  assert.deepEqual(result.runnerIds, ['runner-ok', 'runner-fail'])
  assert.deepEqual(result.warnings, ['runner-fail: nope'])
})

test('dashboard health includes the netlify access verdict only for authenticated readers', async () => {
  const netlifyAccess = {
    ok: false,
    code: 'no_access',
    message: 'Logged in as david@example.com, but that account cannot access site site-1.',
    account: { email: 'david@example.com' },
    site: null,
  }
  const netlifyContext = {
    account: { email: 'david@example.com' },
    linkedSites: [{
      siteId: 'site-1',
      name: 'demo-site',
      adminUrl: 'https://app.netlify.com/projects/demo-site/agent-runs',
      source: '.netlify/state.json',
      configSource: '',
      filter: '',
      accessible: false,
      accessCode: 'no_access',
    }],
    target: null,
    targetError: 'No target',
  }
  const server = await startDashboardServer({ projectRoot: process.cwd(), netlifyAccess, netlifyContext })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const anonymous = await requestJson(`${base}/api/health`)
    assert.equal(anonymous.statusCode, 200)
    assert.equal(Object.hasOwn(anonymous.payload, 'netlifyAccess'), false)
    assert.equal(Object.hasOwn(anonymous.payload, 'netlifyContext'), false)

    const authenticated = await requestJson(`${base}/api/health`, { token: server.token })
    assert.equal(authenticated.statusCode, 200)
    assert.deepEqual(authenticated.payload.netlifyAccess, netlifyAccess)
    assert.deepEqual(authenticated.payload.netlifyContext, netlifyContext)
  } finally {
    await server.close()
  }
})

test('dashboard persists terminal events durably when the child exits without one', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nax-silent-exit-'))
  const durable = { runId: 'run-silent', flowId: 'review', dir }
  const logPath = path.join(dir, 'events.jsonl')
  appendEventLog(logPath, { type: 'workflow_started', seq: 1, runId: 'run-silent' })
  appendEventLog(logPath, { type: 'agent_status', seq: 2, runId: 'run-silent', stepId: 'review', agent: 'codex', status: 'submitted' })

  const appended = _private.appendMissingTerminalEvents({
    status: 'failed',
    runId: 'run-silent',
    flowId: 'review',
    stderr: 'boom line one\nnetlify agents:create failed: Not Found\n',
    exitCode: 1,
    signal: null,
    durationMs: 1234,
  }, durable)

  assert.equal(appended, true)
  const events = fs.readFileSync(logPath, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
  assert.deepEqual(events.map((event) => event.type), ['workflow_started', 'agent_status', 'error', 'exited'])
  assert.equal(events[2].message, 'netlify agents:create failed: Not Found')
  assert.equal(events[2].seq, 3)
  assert.equal(events[3].seq, 4)
  assert.equal(events[3].status, 'failed')
  assert.equal(events[3].exitCode, 1)
})

test('dashboard does not duplicate terminal events the child already logged', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nax-terminal-exit-'))
  const durable = { runId: 'run-done', flowId: 'review', dir }
  const logPath = path.join(dir, 'events.jsonl')
  appendEventLog(logPath, { type: 'workflow_started', seq: 1, runId: 'run-done' })
  appendEventLog(logPath, { type: 'workflow_failed', seq: 2, runId: 'run-done', status: 'failed', message: 'Submission failed' })

  const appended = _private.appendMissingTerminalEvents({
    status: 'failed',
    runId: 'run-done',
    flowId: 'review',
    stderr: 'whatever\n',
    exitCode: 1,
  }, durable)

  assert.equal(appended, false)
  const events = fs.readFileSync(logPath, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
  assert.deepEqual(events.map((event) => event.type), ['workflow_started', 'workflow_failed'])
})

/** @param {string} projectRoot @param {string} runId @param {Record<string, unknown>} [overrides] */
function writeResumeFixture(projectRoot, runId, overrides = {}) {
  const dir = path.join(projectRoot, '.nax', 'workflows', runId)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(projectRoot, 'review.md'), '---\ntitle: Review\n---\n\nReview it.\n')
  fs.writeFileSync(path.join(dir, 'workflow.json'), JSON.stringify({
    runId,
    flowId: 'resume-flow',
    transport: 'netlify-api',
    status: 'interrupted',
    branch: 'main',
    flow: { id: 'resume-flow', title: 'Resume flow', dir: projectRoot, steps: [{ id: 'review', title: 'Review', submit: 'new-run', prompt: 'review.md', agents: ['claude', 'codex'] }] },
    steps: [{ id: 'review', status: 'running', runs: [
      { agent: 'claude', instanceId: 'claude:auto:auto', status: 'completed', runnerId: 'r1', resultText: 'done', promptText: 'p' },
      { agent: 'codex', instanceId: 'codex:auto:auto', status: 'failed', runnerId: 'r2', promptText: 'p' },
    ] }],
    ...overrides,
  }))
  return dir
}

test('dashboard resume refuses with 409 before starting anything', async () => {
  const { runLockDir } = require('../../src/storage/local/run-lock')
  const projectRoot = tmpRoot()
  writeResumeFixture(projectRoot, 'run-done', { status: 'completed', steps: [{ id: 'review', status: 'completed', runs: [{ agent: 'claude', status: 'completed', resultText: 'ok' }] }] })
  writeResumeFixture(projectRoot, 'run-ambiguous', { steps: [{ id: 'review', status: 'running', runs: [{ agent: 'claude', instanceId: 'claude:auto:auto', status: 'pending', runnerId: '', sentAt: '2026-09-25T12:00:00.000Z', promptText: 'p' }] }] })
  const lockedDir = writeResumeFixture(projectRoot, 'run-locked')
  fs.mkdirSync(runLockDir(lockedDir), { recursive: true })
  fs.writeFileSync(path.join(runLockDir(lockedDir), 'owner.json'), JSON.stringify({ pid: process.pid, hostname: os.hostname(), nonce: 'n', command: 'nax run --resume run-locked' }))
  const server = await startDashboardServer({ projectRoot })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const done = await postJson(`${base}/api/runs/run-done/resume`, server.token, {})
    assert.equal(done.statusCode, 409)
    assert.equal(done.payload.error.code, 'not_resumable')
    const ambiguous = await postJson(`${base}/api/runs/run-ambiguous/resume`, server.token, {})
    assert.equal(ambiguous.statusCode, 409)
    assert.equal(ambiguous.payload.error.code, 'resume_ambiguous_submission')
    const locked = await postJson(`${base}/api/runs/run-locked/resume`, server.token, {})
    assert.equal(locked.statusCode, 409)
    assert.equal(locked.payload.error.code, 'run_locked')
    const missing = await postJson(`${base}/api/runs/nope/resume`, server.token, {})
    assert.equal(missing.statusCode, 404)
    const preview = await requestJson(`${base}/api/runs/run-locked/resume-preview`, { token: server.token })
    assert.equal(preview.statusCode, 200)
    assert.equal(preview.payload.blocked.code, 'run_locked')
  } finally {
    await server.close()
  }
})

test('dashboard resume with a request id executes once and replays the same result', async () => {
  const projectRoot = tmpRoot()
  // Nothing needs resubmitting (one kept, one cancelled), so the real in-process resume stays offline.
  writeResumeFixture(projectRoot, 'run-replay', {
    options: { branch: 'main', netlifySiteId: 'site_test' },
    steps: [{ id: 'review', status: 'running', runs: [
      { agent: 'claude', instanceId: 'claude:auto:auto', status: 'completed', runnerId: 'r1', resultText: 'done', promptText: 'p' },
      { agent: 'codex', instanceId: 'codex:auto:auto', status: 'cancelled', runnerId: 'r2', promptText: 'p' },
    ] }],
  })
  const server = await startDashboardServer({ projectRoot })
  try {
    const base = `http://127.0.0.1:${server.port}`
    const first = await postJson(`${base}/api/runs/run-replay/resume`, server.token, { requestId: 'request-1' })
    assert.equal(first.statusCode, 202, JSON.stringify(first.payload))
    assert.equal(first.payload.replayed, false)
    const second = await postJson(`${base}/api/runs/run-replay/resume`, server.token, { requestId: 'request-1' })
    assert.equal(second.statusCode, 202)
    assert.equal(second.payload.replayed, true)
    assert.equal(second.payload.run.id, first.payload.run.id)
    const conflicting = await postJson(`${base}/api/runs/run-replay/resume`, server.token, { requestId: 'request-1', includeCancelled: true })
    assert.equal(conflicting.statusCode, 409)
  } finally {
    await server.close()
  }
})
