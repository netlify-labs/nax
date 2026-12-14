const assert = require('node:assert/strict')
const { test } = require('node:test')

const {
  AGENT_CONFIGURATION_CATALOG,
  SUPPORTED_AGENT_PROVIDERS,
  formatAgentConfigLabel,
  getAgentEffortOptions,
  getAgentModelOptions,
  getAgentProviderLabel,
  getBestModelForProvider,
  getEffortAvailabilityNotice,
  getHighestEffortForModel,
  normalizeAgentProvider,
  normalizeProviderEffortMap,
  normalizeProviderModelMap,
  resolveAgentRunConfig,
  validateAgentConfig,
} = require('../../src/core/agents/configuration')

/** @type {Record<string, string[]>} */
const EXPECTED_MODELS = {
  claude: [
    'claude-opus-5-5',
    'claude-opus-5',
    'claude-opus-4-8',
    'claude-fable-5-2',
    'claude-fable-5-1',
    'claude-fable-5',
    'claude-sonnet-5-5',
    'claude-sonnet-5',
    'claude-haiku-5-5',
    'claude-haiku-4-5',
  ],
  antigravity: [
    'gemini-4-argon',
    'gemini-3.1-pro',
    'gemini-3.8-flash',
  ],
  codex: [
    'gpt-6.1-sol',
    'gpt-6-astra',
    'gpt-6-sol',
    'gpt-6-luna',
    'gpt-5.6-terra',
    'gpt-5.6-luna',
    'gpt-5.4-mini',
  ],
  opencode: [
    'moonshotai/kimi-k3',
    'moonshotai/kimi-k2.7-code',
    'z-ai/glm-5.3-flash',
    'deepseek/deepseek-v4-pro',
    'deepseek/deepseek-v4.1-flash',
    'x-ai/grok-4.7',
    'x-ai/grok-4.6',
    'minimax/minimax-m3',
    'mistralai/mistral-large-4-0',
  ],
  muse: [
    'muse-wonder-1.0',
    'muse-spark-1.3',
    'muse-spark-1.2',
  ],
  grok: [
    'grok-4.7',
    'grok-4.6',
    'grok-4.5',
    'grok-4.3',
    'grok-4.20-0309-reasoning',
    'grok-4.20-0309-non-reasoning',
  ],
}

const EXPECTED_LABELS = {
  'claude-opus-5-5': 'Opus 5.5',
  'claude-opus-5': 'Opus 5',
  'claude-opus-4-8': 'Opus 4.8',
  'claude-fable-5-2': 'Fable 5.2',
  'claude-fable-5-1': 'Fable 5.1',
  'claude-fable-5': 'Fable 5',
  'claude-sonnet-5-5': 'Sonnet 5.5',
  'claude-sonnet-5': 'Sonnet 5',
  'claude-haiku-5-5': 'Haiku 5.5',
  'claude-haiku-4-5': 'Haiku 4.5',
  'gemini-4-argon': 'Gemini 4 Argon',
  'gemini-3.1-pro': 'Gemini 3.1 Pro',
  'gemini-3.8-flash': 'Gemini 3.8 Flash',
  'gpt-6.1-sol': 'GPT 6.1 Sol',
  'gpt-6-astra': 'GPT 6 Astra',
  'gpt-6-sol': 'GPT 6 Sol',
  'gpt-6-luna': 'GPT 6 Luna',
  'gpt-5.6-terra': 'GPT 5.6 Terra',
  'gpt-5.6-luna': 'GPT 5.6 Luna',
  'gpt-5.4-mini': 'GPT 5.4 Mini',
  'moonshotai/kimi-k3': 'Kimi K3',
  'moonshotai/kimi-k2.7-code': 'Kimi K2.7 Code',
  'z-ai/glm-5.3-flash': 'GLM 5.3 Flash',
  'deepseek/deepseek-v4-pro': 'DeepSeek V4 Pro',
  'deepseek/deepseek-v4.1-flash': 'DeepSeek V4.1 Flash',
  'x-ai/grok-4.7': 'Grok 4.7',
  'x-ai/grok-4.6': 'Grok 4.6',
  'minimax/minimax-m3': 'MiniMax M3',
  'mistralai/mistral-large-4-0': 'Mistral Large 4',
  'muse-wonder-1.0': 'Muse Wonder 1.0',
  'muse-spark-1.3': 'Muse Spark 1.3',
  'muse-spark-1.2': 'Muse Spark 1.2',
  'grok-4.7': 'Grok 4.7',
  'grok-4.6': 'Grok 4.6',
  'grok-4.5': 'Grok 4.5',
  'grok-4.3': 'Grok 4.3',
  'grok-4.20-0309-reasoning': 'Grok 4.20 Reasoning',
  'grok-4.20-0309-non-reasoning': 'Grok 4.20 Non-Reasoning',
}

test('catalog matches the verified React UI snapshot and remains serializable', () => {
  assert.deepEqual(SUPPORTED_AGENT_PROVIDERS, ['claude', 'antigravity', 'codex', 'opencode', 'muse', 'grok'])
  assert.deepEqual(AGENT_CONFIGURATION_CATALOG.provenance, {
    source: 'netlify-react-ui AgentConfigModal/models.ts',
    commit: '54df4988',
    syncedAt: '2026-12-14',
  })
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(AGENT_CONFIGURATION_CATALOG)))

  const actualModels = Object.fromEntries(
    AGENT_CONFIGURATION_CATALOG.providers.map((provider) => [
      provider.id,
      provider.models.map((model) => model.id),
    ]),
  )
  assert.deepEqual(actualModels, EXPECTED_MODELS)
  const actualLabels = Object.fromEntries(
    AGENT_CONFIGURATION_CATALOG.providers.flatMap((provider) =>
      provider.models.map((model) => [model.id, model.label])),
  )
  assert.deepEqual(actualLabels, EXPECTED_LABELS)
})

test('gemini is an alias for antigravity everywhere a provider is named', () => {
  assert.equal(normalizeAgentProvider('gemini'), 'antigravity')
  assert.equal(normalizeAgentProvider(' Gemini '), 'antigravity')
  assert.equal((/** @type {string[]} */ (SUPPORTED_AGENT_PROVIDERS)).includes('gemini'), false)
  assert.deepEqual(
    validateAgentConfig({ agent: 'gemini', model: 'gemini-4-argon', effort: 'high' }),
    { agent: 'antigravity', model: 'gemini-4-argon', effort: 'high', warnings: [] },
  )
  assert.deepEqual(normalizeProviderModelMap(['gemini=gemini-4-argon']), { antigravity: 'gemini-4-argon' })
  assert.deepEqual(
    resolveAgentRunConfig('gemini', { defaults: { models: { gemini: 'gemini-3.8-flash' } } }),
    { agent: 'antigravity', model: 'gemini-3.8-flash', warnings: [] },
  )
  assert.throws(
    () => normalizeProviderModelMap(['gemini=gemini-4-argon', 'antigravity=gemini-3.1-pro']),
    { code: 'duplicate_model_assignment' },
  )
  assert.equal(getAgentProviderLabel('gemini'), 'Antigravity')
  assert.equal(getBestModelForProvider('gemini'), 'gemini-4-argon')
})

test('Auto omits both model and effort', () => {
  assert.deepEqual(resolveAgentRunConfig('claude'), { agent: 'claude', warnings: [] })
  assert.deepEqual(resolveAgentRunConfig('claude', {
    defaults: {
      models: { claude: 'claude-opus-4-8' },
      efforts: { claude: 'high' },
    },
    step: {
      models: { claude: 'Auto' },
      efforts: { claude: 'AUTO' },
    },
  }), { agent: 'claude', warnings: [] })
})

test('Claude, Codex, Antigravity, and Muse models accept every low/medium/high effort', () => {
  for (const agent of ['claude', 'codex', 'antigravity', 'muse']) {
    for (const model of EXPECTED_MODELS[agent]) {
      if (model === 'gemini-3.1-pro') continue
      for (const effort of ['low', 'medium', 'high']) {
        assert.deepEqual(
          validateAgentConfig({ agent, model, effort }),
          { agent, model, effort, warnings: [] },
          JSON.stringify({ agent, model, effort }),
        )
      }
    }
  }
})

test('restricted effort matrices and Max wire translations are exhaustive', () => {
  /** @type {Array<[string, string, string[], { max?: string }]>} */
  const cases = [
    ['opencode', 'moonshotai/kimi-k3', ['low', 'high', 'max'], { max: 'max' }],
    ['opencode', 'moonshotai/kimi-k2.7-code', [], {}],
    ['opencode', 'z-ai/glm-5.3-flash', ['low', 'high', 'max'], { max: 'max' }],
    ['opencode', 'deepseek/deepseek-v4-pro', ['high', 'max'], { max: 'xhigh' }],
    ['opencode', 'deepseek/deepseek-v4.1-flash', ['low', 'high', 'max'], { max: 'max' }],
    ['opencode', 'x-ai/grok-4.7', ['low', 'medium', 'high', 'max'], { max: 'xhigh' }],
    ['opencode', 'x-ai/grok-4.6', ['low', 'medium', 'high', 'max'], { max: 'xhigh' }],
    ['opencode', 'minimax/minimax-m3', [], {}],
    ['opencode', 'mistralai/mistral-large-4-0', [], {}],
    ['antigravity', 'gemini-3.1-pro', ['low', 'high'], {}],
    ['grok', 'grok-4.7', ['low', 'medium', 'high', 'max'], { max: 'xhigh' }],
    ['grok', 'grok-4.6', ['low', 'medium', 'high', 'max'], { max: 'xhigh' }],
    ['grok', 'grok-4.5', ['low', 'medium', 'high', 'max'], { max: 'xhigh' }],
    ['grok', 'grok-4.3', ['low', 'medium', 'high', 'max'], { max: 'xhigh' }],
    ['grok', 'grok-4.20-0309-reasoning', ['low', 'medium', 'high', 'max'], { max: 'xhigh' }],
    ['grok', 'grok-4.20-0309-non-reasoning', [], {}],
  ]
  assert.deepEqual(
    cases.filter(([agent]) => agent === 'opencode' || agent === 'grok').map(([, model]) => model),
    [...EXPECTED_MODELS.opencode, ...EXPECTED_MODELS.grok],
  )
  const candidateEfforts = ['low', 'medium', 'high', 'max', 'xhigh']

  for (const [agent, model, allowed, translations] of cases) {
    for (const effort of candidateEfforts) {
      const shouldAllow = allowed.includes(effort)
        || (effort === 'xhigh' && translations.max === 'xhigh')
      if (!shouldAllow) {
        assert.throws(
          () => validateAgentConfig({ agent, model, effort }),
          { code: 'unsupported_model_effort' },
          JSON.stringify({ model, effort, allowed }),
        )
        continue
      }
      const result = validateAgentConfig({ agent, model, effort })
      const expectedEffort = effort === 'max' ? (translations.max || 'max') : effort
      assert.equal(result.effort, expectedEffort, JSON.stringify({ model, effort, result }))
    }
  }
})

test('resolution precedence resets stale effort on model changes', () => {
  const defaults = {
    models: { claude: 'claude-opus-4-8' },
    efforts: { claude: 'high' },
  }
  assert.deepEqual(resolveAgentRunConfig('claude', {
    defaults,
    step: { models: { claude: 'claude-sonnet-5' } },
  }), {
    agent: 'claude',
    model: 'claude-sonnet-5',
    warnings: [],
  })
  assert.deepEqual(resolveAgentRunConfig('claude', {
    defaults,
    step: { efforts: { claude: 'medium' } },
  }), {
    agent: 'claude',
    model: 'claude-opus-4-8',
    effort: 'medium',
    warnings: [],
  })
  assert.deepEqual(resolveAgentRunConfig('claude', {
    defaults,
    step: {
      models: { claude: 'claude-sonnet-5' },
      efforts: { claude: 'low' },
    },
    globalCli: {
      models: { claude: 'claude-fable-5' },
      efforts: { claude: 'medium' },
    },
    stepCli: {
      models: { claude: 'claude-opus-5' },
      efforts: { claude: 'high' },
    },
  }), {
    agent: 'claude',
    model: 'claude-opus-5',
    effort: 'high',
    warnings: [],
  })
})

test('known invalids fail before mutation', () => {
  assert.throws(
    () => validateAgentConfig({ agent: 'unknown', model: 'future-model' }),
    { code: 'unsupported_agent' },
  )
  assert.throws(
    () => validateAgentConfig({ agent: 'claude', effort: 'high' }),
    { code: 'effort_requires_model' },
  )
  assert.throws(
    () => validateAgentConfig({ agent: 'codex', model: 'claude-opus-4-8' }),
    { code: 'model_provider_mismatch' },
  )
  assert.throws(
    () => validateAgentConfig({
      agent: 'claude',
      model: 'claude-opus-4-8',
      effort: 'maximum-plus',
    }),
    { code: 'unsupported_model_effort' },
  )
})

test('unknown future IDs pass through exactly with warnings', () => {
  const result = validateAgentConfig({
    agent: 'antigravity',
    model: 'gemini-future-experimental',
    effort: 'turbo',
  })
  assert.equal(result.model, 'gemini-future-experimental')
  assert.equal(result.effort, 'turbo')
  assert.equal(result.warnings.length, 2)
  assert.match(result.warnings[0], /not in NAX's .* catalog/)
  assert.match(result.warnings[1], /passed through unchanged/)
})

test('mapping normalizers reject duplicates and old provider-list model forms', () => {
  assert.deepEqual(normalizeProviderModelMap([
    'claude=claude-opus-4-8',
    'codex=gpt-6-sol',
  ]), {
    claude: 'claude-opus-4-8',
    codex: 'gpt-6-sol',
  })
  assert.deepEqual(normalizeProviderEffortMap({ claude: 'High' }), { claude: 'High' })
  assert.throws(
    () => normalizeProviderModelMap(['claude=claude-opus-4-8', 'claude=claude-opus-5']),
    { code: 'duplicate_model_assignment' },
  )
  assert.throws(
    () => normalizeProviderModelMap('claude,codex'),
    /** @param {unknown} error */
    (error) => Boolean(
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'invalid_model_mapping' &&
      'message' in error &&
      /--agents/.test(String(error.message)),
    ),
  )
})

test('catalog helpers preserve unknown values and display Max', () => {
  assert.deepEqual(getAgentModelOptions('claude').slice(0, 2), [
    { id: 'auto', label: 'Auto' },
    { id: 'claude-opus-5-5', label: 'Opus 5.5' },
  ])
  assert.deepEqual(getAgentModelOptions('claude', { includeModel: 'future-model' }).at(-1), {
    id: 'future-model',
    label: 'future-model',
  })
  assert.deepEqual(getAgentEffortOptions('opencode', 'deepseek/deepseek-v4-pro'), [
    { id: 'auto', label: 'Auto' },
    { id: 'high', label: 'High' },
    { id: 'max', label: 'Max' },
  ])
  assert.match(
    getEffortAvailabilityNotice('opencode', 'minimax/minimax-m3'),
    /does not expose/,
  )
  assert.equal(
    formatAgentConfigLabel({ agent: 'opencode', model: 'deepseek/deepseek-v4-pro', effort: 'xhigh' }),
    'OpenCode · DeepSeek V4 Pro · Max',
  )
  assert.equal(
    formatAgentConfigLabel({ agent: 'claude', model: 'future-model', effort: 'turbo' }),
    'Claude · future-model · turbo',
  )
})

test('getBestModelForProvider returns the flagship model per provider', () => {
  assert.equal(getBestModelForProvider('claude'), 'claude-opus-5-5')
  assert.equal(getBestModelForProvider('antigravity'), 'gemini-4-argon')
  assert.equal(getBestModelForProvider('codex'), 'gpt-6.1-sol')
  assert.equal(getBestModelForProvider('opencode'), 'moonshotai/kimi-k3')
  assert.equal(getBestModelForProvider('muse'), 'muse-wonder-1.0')
  assert.equal(getBestModelForProvider('grok'), 'grok-4.7')
  assert.equal(getBestModelForProvider('unknown-provider'), 'auto')
})

test('getHighestEffortForModel returns the top catalog effort or auto', () => {
  assert.equal(getHighestEffortForModel('claude', 'claude-opus-5'), 'high')
  assert.equal(getHighestEffortForModel('opencode', 'z-ai/glm-5.3-flash'), 'max')
  assert.equal(getHighestEffortForModel('antigravity', 'gemini-3.1-pro'), 'high')
  assert.equal(getHighestEffortForModel('grok', 'grok-4.20-0309-non-reasoning'), 'auto')
  assert.equal(getHighestEffortForModel('opencode', 'moonshotai/kimi-k3'), 'max')
  assert.equal(getHighestEffortForModel('opencode', 'moonshotai/kimi-k2.7-code'), 'auto')
  assert.equal(getHighestEffortForModel('claude', 'auto'), 'auto')
})

test('catalog exposes a configurable defaultModel per provider (Claude = Opus 5.5)', () => {
  const byId = Object.fromEntries(
    AGENT_CONFIGURATION_CATALOG.providers.map((p) => [p.id, p.defaultModel]),
  )
  assert.deepEqual(byId, {
    claude: 'claude-opus-5-5',
    antigravity: 'gemini-4-argon',
    codex: 'gpt-6.1-sol',
    opencode: 'moonshotai/kimi-k3',
    muse: 'muse-wonder-1.0',
    grok: 'grok-4.7',
  })
  // every defaultModel is a real model of its provider
  for (const p of AGENT_CONFIGURATION_CATALOG.providers) {
    assert.ok(p.models.some((m) => m.id === p.defaultModel), `${p.id} default missing`)
  }
})
