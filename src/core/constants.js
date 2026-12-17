/** @type {string[]} */
const DEFAULT_AGENT_PROVIDERS = ['claude', 'antigravity', 'codex']
const DEFAULT_AGENT_CSV = DEFAULT_AGENT_PROVIDERS.join(',')
/** @type {string[]} */
const DEFAULT_FOLLOWUP_AGENTS = ['codex']
/** Minutes a Netlify agent runner session can run before the platform stops it. */
const AGENT_RUNNER_MAX_MINUTES = 25
/** Maximum resolved agent instances allowed in one workflow step. */
const MAX_STEP_AGENT_INSTANCES = 4

/** @type {string[]} */
const TERMINAL_RUN_STATUS_VALUES = ['complete', 'completed', 'failed', 'timeout', 'cancelled', 'canceled', 'dry-run']
/** @type {string[]} */
const CANCELLED_RUN_STATUS_VALUES = ['cancelled', 'canceled']
/** @type {string[]} */
const FAILED_RUN_STATUS_VALUES = ['failed', 'timeout']

/** Findings adapter ids a flow may declare in `findings.adapter`; implementations live in src/workflows/findings. */
const FINDINGS_ADAPTER_IDS = ['review-consensus']

/**
 * Accepted transport request values mapped to their canonical transport.
 * @type {Record<'auto' | 'github' | 'github-actions' | 'actions' | 'netlify-api' | 'local' | 'local-machine' | 'machine', 'auto' | 'github' | 'netlify-api'>}
 */
const TRANSPORT_ALIASES = {
  auto: 'auto',
  github: 'github',
  'github-actions': 'github',
  actions: 'github',
  'netlify-api': 'netlify-api',
  local: 'netlify-api',
  'local-machine': 'netlify-api',
  machine: 'netlify-api',
}

module.exports = {
  AGENT_RUNNER_MAX_MINUTES,
  CANCELLED_RUN_STATUS_VALUES,
  DEFAULT_AGENT_CSV,
  DEFAULT_AGENT_PROVIDERS,
  DEFAULT_FOLLOWUP_AGENTS,
  FAILED_RUN_STATUS_VALUES,
  FINDINGS_ADAPTER_IDS,
  MAX_STEP_AGENT_INSTANCES,
  TERMINAL_RUN_STATUS_VALUES,
  TRANSPORT_ALIASES,
}
