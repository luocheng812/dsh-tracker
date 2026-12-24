/** Structural response types shared by the client views (the Host routes return these shapes). */
import type { PlatformCapabilities } from '../shared/contracts.ts'

export type CapabilityMap = Partial<Omit<PlatformCapabilities, 'issues' | 'milestones' | 'pulls'>> & {
  issues?: string[] | Record<string, boolean>
  milestones?: string[] | Record<string, boolean>
  pulls?: string[] | Record<string, boolean>
  reviewVerdicts?: string[]
  reviewCommentPosition?: boolean
  [key: string]: any
}

export interface Account {
  platform: string
  host?: string
  authenticated: boolean
  login?: string
}
export interface Policy {
  writeEnabled: boolean
  allowRepos?: string[]
  dryRun?: boolean
  agentWrites?: boolean
}
export interface Status {
  accounts: Account[]
  problems?: any[]
  policy: Policy
  capabilities?: Record<string, CapabilityMap>
}

export interface Project {
  platform: string
  host?: string
  id: string
  path: string
  slug?: string
  webUrl?: string
  defaultBranch?: string | null
  private?: boolean
}

export interface PageInfo {
  nextPage: number | null
  total?: number | null
}
export interface Page<T = any> {
  items: T[]
  page: PageInfo
  failures?: { platform?: string; message: string }[]
}

export interface PullRef {
  ref: string
  sha?: string
}
export interface Pull {
  id: string
  number: number
  title: string
  body?: string
  state: 'open' | 'closed' | 'merged'
  isDraft?: boolean
  head?: PullRef
  base?: PullRef
  author?: { login: string } | null
  updatedAt?: string
  createdAt?: string
  webUrl?: string
}
export interface Issue {
  id: string
  number: number
  title: string
  body?: string
  state: string
  rawState?: string
  labels?: { name: string }[]
  milestone?: { number: number; title: string } | null
  author?: { login: string } | null
  assignees?: { login: string }[]
  createdAt?: string
  updatedAt?: string
  commentCount?: number | null
  webUrl?: string
}

export interface SettingsData {
  values: Record<string, any>
  tokens: Record<string, any>
  writable?: { config?: boolean; tokens?: boolean }
  defaults?: { tokenRefs?: Record<string, string>; envNames?: Record<string, string>; apiBase?: Record<string, string> }
}
