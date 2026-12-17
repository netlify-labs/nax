const test = require('node:test')
const assert = require('node:assert/strict')

const { buildNaxProgram, validateAgentName } = require('../../src/cli/commands/nax')
const {
  actionOptions,
  collectOption,
  mergeCommandOptions,
} = require('../../src/cli/commands/options')

/**
 * Recorded parser action.
 * @typedef {{
 *   name: string,
 *   args: unknown[],
 * }} RecordedCall
 */

/**
 * Builds an isolated parser with stubbed handlers.
 * @returns {{
 *   calls: RecordedCall[],
 *   output: () => string,
 *   program: import('commander').Command,
 * }}
 */
function makeProgram() {
  /** @type {RecordedCall[]} */
  const calls = []
  let stdout = ''
  let stderr = ''
  const record = (name, ...args) => {
    calls.push({ name, args })
  }
  const program = buildNaxProgram({
    actionOptions,
    collectOption,
    handlers: {
      acp: (options) => record('acp', options),
      clean: (target, options) => record('clean', target, options),
      costs: (options) => record('costs', options),
      ci: (commandParts, options) => {
        record('ci', commandParts, options)
        return { skipped: true, status: 0 }
      },
      comment: (prompt, options) => record('comment', prompt, options),
      handoff: (runId, options) => record('handoff', runId, options),
      init: (options) => record('init', options),
      issue: (prompt, options) => record('issue', prompt, options),
      list: (options) => record('list', options),
      lint: (flows, options) => record('lint', flows, options),
      mcp: (options) => record('mcp', options),
      mcpDoctor: (options) => record('mcpDoctor', options),
      mcpSetupClaude: (options) => record('mcpSetupClaude', options),
      previewBoxes: (flow, options) => record('previewBoxes', flow, options),
      previewSpinner: (options) => record('previewSpinner', options),
      resume: (runId, options) => record('resume', runId, options),
      retry: (runId, options) => record('retry', runId, options),
      salvage: (options) => record('salvage', options),
      run: (workflow, options) => record('run', workflow, options),
      skills: (subcommand, options) => record('skills', subcommand, options),
      sync: (target, options) => record('sync', target, options),
      dashboard: (flow, options) => record('dashboard', flow, options),
    },
    mergeCommandOptions,
    version: '9.8.7-test',
  })
  program.exitOverride()
  program.configureOutput({
    writeOut: (value) => {
      stdout += value
    },
    writeErr: (value) => {
      stderr += value
    },
  })
  return {
    calls,
    output: () => `${stdout}${stderr}`,
    program,
  }
}

/**
 * Parses one nax invocation.
 * @param {import('commander').Command} program
 * @param {string[]} args
 * @returns {Promise<void>}
 */
async function parse(program, args) {
  await program.parseAsync(['node', 'nax', ...args])
}

test('bare nax prints compact root help without execution flags', async () => {
  const { calls, output, program } = makeProgram()

  await parse(program, [])
  const normalizedOutput = output().replace(/\s+/g, ' ')

  assert.deepEqual(calls, [])
  assert.match(output(), /NAX runs repeatable multi-step agent workflows/)
  assert.match(output(), /Docs: https:\/\/netlify-agent-executor\.netlify\.app\/?/)
  assert.match(output(), /Usage: nax \[command\]/)
  assert.match(output(), /-v, --version/)
  assert.match(output(), /run \[flow\] \[options\]/)
  assert.match(output(), /handoff \[run-id\] \[options\]/)
  assert.match(output(), /dashboard \[options\] \[workflow\]/)
  assert.match(normalizedOutput, /admin skills install Install ai skills to help your agents build nax workflows/)
  assert.doesNotMatch(output(), /admin skills list/)
  assert.doesNotMatch(output(), /--agent/)
  assert.doesNotMatch(output(), /recent/)
  assert.doesNotMatch(output(), /\n\s*admin\s+Advanced maintenance commands/)
  assert.doesNotMatch(output(), /ci \[options\]/)
})

test('root version flags print package version without routing to a handler', async () => {
  for (const flag of ['--version', '-v']) {
    const { calls, output, program } = makeProgram()

    await assert.rejects(parse(program, [flag]), { code: 'commander.version' })

    assert.deepEqual(calls, [])
    assert.equal(output(), '9.8.7-test\n')
  }
})

test('advanced help reveals hidden admin and engineering commands', async () => {
  const { output, program } = makeProgram()

  await parse(program, ['help', '--all'])

  assert.match(output(), /admin\s+Advanced maintenance commands/)
  assert.match(output(), /ci \[options\] <command\.\.\.>/)
  assert.match(output(), /issue \[options\] \[prompt\]/)
  assert.match(output(), /mcp \[options\]\s+Serve the NAX control plane over MCP stdio/)
})

test('nax run routes workflow execution and retry execution', async () => {
  const { calls, program } = makeProgram()

  await parse(program, ['run', 'review', '--branch', '#123', '--force'])
  await parse(program, ['run', '--retry', 'run-1'])
  await parse(program, ['run', 'review', '--retry', 'run-2', '--step', 'audit'])

  assert.equal(calls[0].name, 'run')
  assert.equal(calls[0].args[0], 'review')
  assert.equal(/** @type {{ branch?: string, force?: boolean }} */ (calls[0].args[1]).branch, '#123')
  assert.equal(/** @type {{ branch?: string, force?: boolean }} */ (calls[0].args[1]).force, true)
  assert.deepEqual(calls.slice(1).map((call) => [call.name, call.args[0], /** @type {{ flow?: string }} */ (call.args[1]).flow]), [
    ['retry', 'run-1', ''],
    ['retry', 'run-2', 'review'],
  ])
})

test('nax run --resume routes to resume with its flags', async () => {
  const { calls, program } = makeProgram()
  await parse(program, ['run', '--resume', 'run-9', '--dry', '--include-cancelled', '--force'])
  assert.equal(calls[0].name, 'resume')
  assert.equal(calls[0].args[0], 'run-9')
  const options = /** @type {{ dry?: boolean, includeCancelled?: boolean, force?: boolean }} */ (calls[0].args[1])
  assert.deepEqual([options.dry, options.includeCancelled, options.force], [true, true, true])
})

test('nax run agent routes positional and flagged prompts', async () => {
  const { calls, program } = makeProgram()

  await parse(program, ['run', 'agent', 'codex', 'Review', 'this', '--dry'])
  await parse(program, ['run', 'agent', 'claude', '--prompt', 'Check this', '--transport', 'netlify-api'])
  await parse(program, ['run', 'agent', 'opencode', 'Inspect this', '--model', 'z-ai/glm-5.2', '--effort', 'max'])

  assert.equal(calls[0].name, 'run')
  assert.equal(calls[0].args[0], null)
  assert.deepEqual({
    agent: /** @type {{ agent?: string, prompt?: string, dry?: boolean }} */ (calls[0].args[1]).agent,
    prompt: /** @type {{ agent?: string, prompt?: string, dry?: boolean }} */ (calls[0].args[1]).prompt,
    dry: /** @type {{ agent?: string, prompt?: string, dry?: boolean }} */ (calls[0].args[1]).dry,
  }, { agent: 'codex', prompt: 'Review this', dry: true })
  assert.deepEqual({
    agent: /** @type {{ agent?: string, prompt?: string, transport?: string }} */ (calls[1].args[1]).agent,
    prompt: /** @type {{ agent?: string, prompt?: string, transport?: string }} */ (calls[1].args[1]).prompt,
    transport: /** @type {{ agent?: string, prompt?: string, transport?: string }} */ (calls[1].args[1]).transport,
  }, { agent: 'claude', prompt: 'Check this', transport: 'netlify-api' })
  assert.deepEqual({
    agent: /** @type {{ agent?: string, model?: string, effort?: string }} */ (calls[2].args[1]).agent,
    model: /** @type {{ agent?: string, model?: string, effort?: string }} */ (calls[2].args[1]).model,
    effort: /** @type {{ agent?: string, model?: string, effort?: string }} */ (calls[2].args[1]).effort,
  }, { agent: 'opencode', model: 'z-ai/glm-5.2', effort: 'max' })
})

test('workflow configuration flags preserve repeatable instances and provider-keyed mappings', async () => {
  const { calls, program } = makeProgram()

  await parse(program, [
    'run',
    'review',
    '--agents',
    'claude,codex',
    '--agents',
    'claude:claude-opus-5:high',
    '--models',
    'claude=claude-opus-4-8',
    '--models',
    'codex=gpt-5.6-sol',
    '--efforts',
    'claude=high',
    '--step-agents',
    'synthesize=codex',
    '--step-models',
    'synthesize:codex=gpt-5.6-terra',
    '--step-efforts',
    'synthesize:codex=low',
  ])

  const options = /** @type {Record<string, unknown>} */ (calls[0].args[1])
  assert.deepEqual(options.agents, ['claude,codex', 'claude:claude-opus-5:high'])
  assert.deepEqual(options.models, [
    'claude=claude-opus-4-8',
    'codex=gpt-5.6-sol',
  ])
  assert.deepEqual(options.efforts, ['claude=high'])
  assert.deepEqual(options.stepAgents, ['synthesize=codex'])
  assert.deepEqual(options.stepModels, ['synthesize:codex=gpt-5.6-terra'])
  assert.deepEqual(options.stepEfforts, ['synthesize:codex=low'])
})

test('agent names are restricted to supported Netlify agents', () => {
  assert.equal(validateAgentName('Codex'), 'codex')
  assert.equal(validateAgentName('OpenCode'), 'opencode')
  assert.equal(validateAgentName('Antigravity'), 'antigravity')
  assert.equal(validateAgentName('Gemini'), 'antigravity')
  assert.equal(validateAgentName('muse'), 'muse')
  assert.throws(() => validateAgentName('grok'), /Unknown agent "grok"/)
  assert.throws(() => validateAgentName('cdx'), /Did you mean codex/)
  assert.throws(() => validateAgentName('gpt-9'), /Expected one of: claude, antigravity, codex, opencode, muse\./)
})

test('dashboard tails by default and --no-tail opts out', async () => {
  const defaultInvocation = makeProgram()
  await parse(defaultInvocation.program, ['dashboard', 'review'])

  const quietInvocation = makeProgram()
  await parse(quietInvocation.program, ['dashboard', '--no-tail'])

  assert.equal(defaultInvocation.calls[0].name, 'dashboard')
  assert.equal(/** @type {{ tail?: boolean }} */ (defaultInvocation.calls[0].args[1]).tail, true)
  assert.equal(quietInvocation.calls[0].name, 'dashboard')
  assert.equal(/** @type {{ tail?: boolean }} */ (quietInvocation.calls[0].args[1]).tail, false)
})

test('dashboard advertises MCP discovery by default and supports an explicit opt-out', async () => {
  const defaultInvocation = makeProgram()
  await parse(defaultInvocation.program, ['dashboard'])

  const unadvertisedInvocation = makeProgram()
  await parse(unadvertisedInvocation.program, ['dashboard', '--no-mcp-advertise'])

  assert.equal(/** @type {{ mcpAdvertise?: boolean }} */ (defaultInvocation.calls[0].args[1]).mcpAdvertise, true)
  assert.equal(/** @type {{ mcpAdvertise?: boolean }} */ (unadvertisedInvocation.calls[0].args[1]).mcpAdvertise, false)
})

test('nax mcp serves directly and routes setup and doctor subcommands', async () => {
  const serve = makeProgram()
  await parse(serve.program, ['mcp', '--project-root', '/tmp/nax-project'])
  assert.equal(serve.calls[0].name, 'mcp')
  assert.equal(/** @type {{ projectRoot?: string }} */ (serve.calls[0].args[0]).projectRoot, '/tmp/nax-project')

  const setup = makeProgram()
  await parse(setup.program, ['mcp', 'setup', 'claude', '--scope', 'local', '--project-root', '/tmp/nax-project', '--dry-run'])
  assert.equal(setup.calls[0].name, 'mcpSetupClaude')
  assert.deepEqual(setup.calls[0].args[0], { scope: 'local', projectRoot: '/tmp/nax-project', dryRun: true })

  const doctor = makeProgram()
  await parse(doctor.program, ['mcp', 'doctor', '--project-root', '/tmp/nax-project'])
  assert.equal(doctor.calls[0].name, 'mcpDoctor')
  assert.deepEqual(doctor.calls[0].args[0], { projectRoot: '/tmp/nax-project' })
})

test('handoff, admin, and hidden ci route to their handlers', async () => {
  const { calls, program } = makeProgram()

  await parse(program, ['handoff', 'run-1', '--path'])
  await parse(program, ['handoff', '--agent', 'gemini', '--workflow', 'run-2'])
  await parse(program, ['admin', 'sync', 'last'])
  await parse(program, ['admin', 'clean', 'blobs', '--force'])
  await parse(program, ['admin', 'skills', 'install'])
  await parse(program, ['admin', 'skills', 'list'])
  await parse(program, ['admin', 'skills', 'check', '--provider', 'codex'])
  await parse(program, ['ci', '--quiet', 'npm', 'test'])

  assert.deepEqual(calls.map((call) => call.name), ['handoff', 'handoff', 'sync', 'clean', 'skills', 'skills', 'skills', 'ci'])
  assert.equal(calls[0].args[0], 'run-1')
  assert.equal(/** @type {{ path?: boolean }} */ (calls[0].args[1]).path, true)
  assert.equal(/** @type {{ agent?: string, workflow?: string }} */ (calls[1].args[1]).agent, 'antigravity')
  assert.deepEqual(calls[2].args, ['last', {}])
  assert.equal(/** @type {{ force?: boolean }} */ (calls[3].args[1]).force, true)
  assert.equal(calls[4].args[0], 'install')
  assert.equal(calls[5].args[0], 'list')
  assert.equal(calls[6].args[0], 'check')
  assert.deepEqual(calls[7].args[0], ['npm', 'test'])
})

test('run agent routes --continue and --no-pr', async () => {
  const { calls, program } = makeProgram()

  await parse(program, ['run', 'agent', 'claude', '--prompt', 'Fix the test', '--continue', 'runner-1', '--no-pr'])
  await parse(program, ['run', 'agent', 'claude', '--prompt', 'Fix the test'])

  const followUp = /** @type {{ continue?: string, pr?: boolean }} */ (calls[0].args[1])
  assert.equal(followUp.continue, 'runner-1')
  assert.equal(followUp.pr, false)
  const fresh = /** @type {{ continue?: string, pr?: boolean }} */ (calls[1].args[1])
  assert.equal(fresh.continue, undefined)
  assert.equal(fresh.pr, true)
})

test('salvage routes its runner, branch, and default-branch options', async () => {
  const { calls, program } = makeProgram()

  await parse(program, ['salvage', '--runner', 'runner-1', '--branch', 'nax/fix', '--session', 'session-1', '--allow-default-branch', '--pr'])

  assert.equal(calls[0].name, 'salvage')
  const options = /** @type {{ runner?: string, branch?: string, session?: string, allowDefaultBranch?: boolean, pr?: boolean }} */ (calls[0].args[0])
  assert.equal(options.pr, true)
  assert.equal(options.runner, 'runner-1')
  assert.equal(options.branch, 'nax/fix')
  assert.equal(options.session, 'session-1')
  assert.equal(options.allowDefaultBranch, true)
})

test('acp routes to the ACP agent server with an optional poll interval', async () => {
  const { calls, program } = makeProgram()

  await parse(program, ['acp', '--poll-interval', '3'])

  assert.equal(calls[0].name, 'acp')
  const options = /** @type {{ pollInterval?: string }} */ (calls[0].args[0])
  assert.equal(options.pollInterval, '3')
})

test('removed root invocations are rejected', async () => {
  for (const args of [
    ['review'],
    ['--agent', 'codex', '--prompt', 'Check this'],
    ['run', '--agent', 'codex'],
    ['recent'],
    ['retry', 'run-1'],
    ['sync', 'last'],
    ['clean', 'blobs'],
    ['skills', 'check'],
  ]) {
    const { program } = makeProgram()
    await assert.rejects(parse(program, args))
  }
})
