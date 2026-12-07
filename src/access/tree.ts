import type { Access, PayloadRequest } from 'payload'
import { totpAccess } from 'payload-totp'

import { can, type MatrixUser } from './matrix'
import { activeUser } from './roles'

/*
 * Shared access for the classification tree and its links (PLAN §8, methodology Table 19):
 * major changes are the Super Admin's, minor ones the knowledge engineer's too.
 */

const matrixUser = (req: PayloadRequest) => activeUser(req.user) as MatrixUser | null
const ALL = { scope: { all: true } } as const

export const treeMajor = (req: PayloadRequest): boolean => can(matrixUser(req), 'tree.major', ALL)
export const treeMinor = (req: PayloadRequest): boolean => can(matrixUser(req), 'tree.minor', ALL)
export const treePropose = (req: PayloadRequest): boolean =>
  can(matrixUser(req), 'tree.propose', ALL)

/**
 * Staff who completed 2FA in this session. For collections that opt out of payload-totp's
 * `read` wrapper so anonymous visitors can read their public rows.
 */
export async function verifiedStaff(args: Parameters<Access>[0]): Promise<boolean> {
  if (!activeUser(args.req.user)) return false
  return (await totpAccess(() => true)(args)) === true
}

/**
 * Active staff acting either through a verified session or through trusted server code.
 * Payload marks every user it authenticates from a request with `_strategy`; a user object
 * without one was passed to the Local API by our own code, such as the scheduled-publish
 * job acting for the editor who scheduled it, which has no session to enter a code in.
 * For collections that opt their writes out of payload-totp's wrapper.
 */
export async function verifiedOrServer(args: Parameters<Access>[0]): Promise<boolean> {
  const user = activeUser(args.req.user)
  if (!user) return false
  if (!(user as { _strategy?: string })._strategy) return true
  return verifiedStaff(args)
}
