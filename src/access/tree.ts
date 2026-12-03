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

/**
 * Staff who completed 2FA in this session. For collections that opt out of payload-totp's
 * `read` wrapper so anonymous visitors can read their public rows.
 */
export async function verifiedStaff(args: Parameters<Access>[0]): Promise<boolean> {
  if (!activeUser(args.req.user)) return false
  return (await totpAccess(() => true)(args)) === true
}
