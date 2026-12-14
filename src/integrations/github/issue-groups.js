const { spawnSync } = require('child_process')

const TITLE_PATTERN = /^(\d{4}-\d{2}-\d{2})\s+(Claude|Antigravity|Gemini|Codex|OpenCode|Muse|Grok)\s+(.+)$/i

/**
 * GitHub issue row used for workflow grouping.
 * @typedef {{
 *   number: number,
 *   title: string,
 *   url?: string,
 *   state?: string,
 *   createdAt?: string,
 * }} IssueListItem
 *
 * Grouped issue member with parsed agent metadata.
 * @typedef {IssueListItem & { agent: string }} IssueGroupMember
 *
 * Workflow issue group.
 * @typedef {{
 *   date: string,
 *   promptTitle: string,
 *   members: IssueGroupMember[],
 *   agents?: string[],
 *   issueNumbers?: number[],
 * }} IssueGroup
 *
 * Issue list loader callback used by issue grouping.
 * @callback IssueListLoader
 * @param {{ repo?: string, limit?: number, state?: string }} input
 * @returns {IssueListItem[]}
 *
 * Recent issue group list options.
 * @typedef {{
 *   repo?: string,
 *   limit?: number,
 *   state?: string,
 *   loader?: IssueListLoader,
 * }} ListRecentIssueGroupsInput
 */

function parseWorkflowTitle(title) {
  const match = String(title || '').match(TITLE_PATTERN)
  if (!match) return null
  return {
    date: match[1],
    agent: match[2].toLowerCase(),
    promptTitle: match[3].trim(),
  }
}

/** @param {{ repo?: string, limit?: number, state?: string }} param0 */
function listRepoIssues({ repo, limit = 60, state = 'all' }) {
  const result = spawnSync(
    'gh',
    [
      'issue',
      'list',
      '--repo',
      repo,
      '--state',
      state,
      '--limit',
      String(limit),
      '--json',
      'number,title,createdAt,url,state',
    ],
    { encoding: 'utf8' },
  )
  if (result.status !== 0) {
    const detail = (result.stderr || '').trim() || (result.stdout || '').trim()
    throw new Error(`Could not list issues in ${repo}: ${detail}`)
  }
  return JSON.parse(result.stdout || '[]')
}

function buildGroups(issues) {
  const map = new Map()
  for (const issue of issues) {
    const parsed = parseWorkflowTitle(issue.title)
    if (!parsed) continue
    const key = `${parsed.date}::${parsed.promptTitle.toLowerCase()}`
    if (!map.has(key)) {
      map.set(key, {
        date: parsed.date,
        promptTitle: parsed.promptTitle,
        members: [],
      })
    }
    map.get(key).members.push({
      number: issue.number,
      agent: parsed.agent,
      title: issue.title,
      url: issue.url,
      state: issue.state,
      createdAt: issue.createdAt,
    })
  }

  for (const group of map.values()) {
    group.members.sort((a, b) => a.number - b.number)
    group.agents = group.members.map((m) => m.agent)
    group.issueNumbers = group.members.map((m) => m.number)
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date)
    return a.promptTitle.localeCompare(b.promptTitle)
  })
}

/** @param {ListRecentIssueGroupsInput} param0 */
function listRecentIssueGroups({ repo, limit = 60, state = 'all', loader = listRepoIssues }) {
  return buildGroups(loader({ repo, limit, state }))
}

function formatGroupHint(group) {
  return group.members
    .map((member) => `${member.agent[0].toUpperCase() + member.agent.slice(1)} #${member.number}`)
    .join(', ')
}

module.exports = {
  buildGroups,
  formatGroupHint,
  listRecentIssueGroups,
  listRepoIssues,
  parseWorkflowTitle,
}
