import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export interface NetlifyTokenResult {
  token: string
  source: string
}

export interface NetlifyCliConfigOptions {
  env?: NodeJS.ProcessEnv
  home?: string
  platform?: NodeJS.Platform
  /**
   * Reads the Netlify CLI's keychain entry for a user id. Defaults to the
   * macOS `security` tool; injectable for tests and other platforms.
   */
  readKeychainToken?: (userId: string) => string
}

/** Keychain service name netlify-cli (@netlify/dev-utils) stores tokens under. */
export const NETLIFY_CLI_KEYCHAIN_SERVICE = 'netlify-cli'

/** Set to `1`/`true` to skip the keychain lookup (e.g. to avoid a macOS prompt). */
export const NETLIFY_KEYCHAIN_DISABLE_ENV = 'NAX_NETLIFY_KEYCHAIN_DISABLED'

const KEYCHAIN_TIMEOUT_MS = 10_000

export interface ResolveNetlifyTokenOptions extends NetlifyCliConfigOptions {
  token?: string
  constructorToken?: string
}

function unique(values: string[]): string[] {
  return [...new Set(values)]
}

/**
 * Returns Netlify CLI config candidates in compatibility order.
 *
 * The platform-specific paths mirror the config-directory subset of
 * env-paths('netlify', { suffix: '' }). macOS/Linux retain nax's historic
 * candidate order; Windows gains its native config path first.
 */
export function netlifyCliConfigCandidates({
  env = process.env,
  home = homedir(),
  platform = process.platform,
}: NetlifyCliConfigOptions = {}): string[] {
  const xdgConfigHome = env.XDG_CONFIG_HOME || join(home, '.config')
  const historic = [
    join(home, 'Library', 'Preferences', 'netlify', 'config.json'),
    join(xdgConfigHome, 'netlify', 'config.json'),
    join(home, '.netlify', 'config.json'),
  ]
  if (platform !== 'win32') return unique(historic)
  const windowsRoot = env.APPDATA || join(home, 'AppData', 'Roaming')
  return unique([
    join(windowsRoot, 'netlify', 'Config', 'config.json'),
    ...historic,
  ])
}

function userIdFromConfig(value: unknown): string {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return ''
  }
  const userId = (value as Record<string, unknown>).userId
  return typeof userId === 'string' ? userId : ''
}

/**
 * netlify-cli >= 23 moves the auth token out of config.json into the OS
 * keychain (service `netlify-cli`, account = the config's userId). On macOS,
 * read it with the system `security` tool so no native dependency is needed.
 * Any failure (no entry, locked keychain, denied access, timeout) returns ''.
 */
export function readMacosKeychainToken(userId: string): string {
  try {
    const output = execFileSync(
      '/usr/bin/security',
      ['find-generic-password', '-s', NETLIFY_CLI_KEYCHAIN_SERVICE, '-a', userId, '-w'],
      {
        encoding: 'utf8',
        timeout: KEYCHAIN_TIMEOUT_MS,
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    )
    return output.trim()
  } catch {
    return ''
  }
}

function keychainDisabled(env: NodeJS.ProcessEnv): boolean {
  const value = String(env[NETLIFY_KEYCHAIN_DISABLE_ENV] || '').trim().toLowerCase()
  return value === '1' || value === 'true'
}

function tokenFromConfig(value: unknown): string {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return ''
  }
  const config = value as Record<string, unknown>
  if (typeof config.userId !== 'string') return ''
  if (
    typeof config.users !== 'object'
    || config.users === null
    || Array.isArray(config.users)
  ) {
    return ''
  }
  const user = (config.users as Record<string, unknown>)[config.userId]
  if (typeof user !== 'object' || user === null || Array.isArray(user)) return ''
  const auth = (user as Record<string, unknown>).auth
  if (typeof auth !== 'object' || auth === null || Array.isArray(auth)) return ''
  const token = (auth as Record<string, unknown>).token
  return typeof token === 'string' ? token : ''
}

export function readNetlifyCliToken(
  options: NetlifyCliConfigOptions = {},
): NetlifyTokenResult {
  const env = options.env ?? process.env
  if (env.NETLIFY_AUTH_TOKEN) {
    return {
      token: env.NETLIFY_AUTH_TOKEN,
      source: 'NETLIFY_AUTH_TOKEN',
    }
  }

  let keychainUserId = ''
  for (const filePath of netlifyCliConfigCandidates({ ...options, env })) {
    if (!existsSync(filePath)) continue
    try {
      const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'))
      const token = tokenFromConfig(parsed)
      if (token) return { token, source: filePath }
      keychainUserId ||= userIdFromConfig(parsed)
    } catch {
      // Missing, unreadable, corrupt, and unfamiliar configs are skipped.
    }
  }

  // The CLI is logged in (a config names the user) but keeps the token in the
  // OS keychain. Only macOS has a default reader; other platforms opt in by
  // passing readKeychainToken.
  const platform = options.platform ?? process.platform
  const readKeychainToken = options.readKeychainToken
    ?? (platform === 'darwin' ? readMacosKeychainToken : undefined)
  if (keychainUserId && readKeychainToken && !keychainDisabled(env)) {
    const token = readKeychainToken(keychainUserId)
    if (token) {
      return { token, source: `keychain:${NETLIFY_CLI_KEYCHAIN_SERVICE}` }
    }
  }
  return { token: '', source: '' }
}

export function resolveNetlifyToken({
  token,
  constructorToken,
  ...cliOptions
}: ResolveNetlifyTokenOptions = {}): NetlifyTokenResult {
  if (token) return { token, source: 'operation' }
  if (constructorToken) return { token: constructorToken, source: 'constructor' }
  return readNetlifyCliToken(cliOptions)
}
