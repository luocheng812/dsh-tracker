/** Local ↔ remote branch links (#29): pure helpers to match a local branch to PRs and issues. */

/** Pull the issue numbers out of closing keywords in PR bodies ("Closes #26", "Fixes #12"). */
export function closingIssueNumbers(text: string | null | undefined): number[] {
  const out: number[] = []
  const re = /(?:^|[^\w])(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s*#(\d+)/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(String(text ?? ''))) !== null) {
    const n = Number(m[1])
    if (Number.isFinite(n) && n > 0 && !out.includes(n)) out.push(n)
  }
  return out
}

/** Candidate issue numbers from a local branch name such as "feat/26-inbox" or "fix/123". */
export function issueNumbersFromBranch(branch: string | null | undefined): number[] {
  const text = String(branch ?? '').trim()
  if (!text) return []
  const out: number[] = []
  const typed = /^[A-Za-z]+\/(\d+)(?:[-_/]|$)/.exec(text)
  if (typed) out.push(Number(typed[1]))
  for (const m of text.matchAll(/(?:^|[-/])(?:issue|gh|fix|feat|bug)[-/:]?(\d+)(?:[-_/]|$)/gi)) {
    const n = Number(m[1])
    if (!out.includes(n)) out.push(n)
  }
  if (!out.length) {
    const loose = /^(?:issue|gh)[-_](\d+)(?:[-_]|$)/i.exec(text)
    if (loose) out.push(Number(loose[1]))
  }
  return out.filter((n) => Number.isFinite(n) && n > 0)
}

/** True when a PR head branch is the local branch (same repo prefix accepted). */
export function branchMatches(pr: any, branch: string | null | undefined, owner = ''): boolean {
  const ref = String(pr?.head?.ref ?? '')
  const want = String(branch ?? '')
  if (!ref || !want) return false
  if (ref === want) return true
  // fork PR heads arrive as "owner:branch" from some query forms
  return Boolean(owner) && ref === owner + ':' + want
}

/** Keep only PRs whose head branch is the given branch, prefer open then by updatedAt desc. */
export function matchPulls(pulls: any, branch: string): any[] {
  const list: any[] = Array.isArray(pulls) ? pulls : []
  return list
    .filter((pr) => branchMatches(pr, branch))
    .sort((a, b) => {
      const rank = (p: any) => (p.state === 'open' ? 0 : p.state === 'merged' ? 1 : 2)
      const d = rank(a) - rank(b)
      if (d !== 0) return d
      return String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? ''))
    })
}

/** Candidate issue numbers for the branch: branch-name numbers plus PR body closing refs. */
export function linkCandidateIssueNumbers(branch: string, pulls: any[] = []): number[] {
  const out = issueNumbersFromBranch(branch)
  for (const pr of Array.isArray(pulls) ? pulls : []) {
    for (const n of closingIssueNumbers(pr?.body)) if (!out.includes(n)) out.push(n)
  }
  return out
}

/** Trim a matched PR down to the fields the link UI needs. */
export function linkPull(pr: any) {
  return {
    number: Number(pr.number),
    title: String(pr.title ?? ''),
    state: String(pr.state ?? ''),
    isDraft: Boolean(pr.isDraft),
    url: String(pr.webUrl ?? pr.url ?? ''),
    head: String(pr.head?.ref ?? ''),
    base: String(pr.base?.ref ?? ''),
    updatedAt: pr.updatedAt ?? null
  }
}

export interface BranchLinksInput {
  dir?: string
  name?: string
  platform?: string
  slug?: string
  branch?: string
  pulls?: any[]
  issues?: any[]
  candidateIssueNumbers?: number[]
  errors?: any[]
  supported?: boolean
}

/** Assemble the final value; errors are kept per source, never invented matches. */
export function buildBranchLinks({
  dir = '',
  name = '',
  platform = '',
  slug = '',
  branch = '',
  pulls = [],
  issues = [],
  candidateIssueNumbers = [],
  errors = [],
  supported = true
}: BranchLinksInput = {}) {
  return {
    dir,
    name,
    platform,
    slug,
    branch,
    supported,
    pulls: pulls.map(linkPull),
    issues: issues.map((issue: any) => ({
      number: Number(issue.number),
      title: String(issue.title ?? ''),
      state: String(issue.state ?? ''),
      url: String(issue.webUrl ?? issue.url ?? ''),
      updatedAt: issue.updatedAt ?? null
    })),
    candidateIssueNumbers,
    errors: Array.isArray(errors) ? errors : []
  }
}
