import { getPayload } from 'payload'
import config from '../../src/payload.config.js'

export const testUser = {
  email: 'e2e-admin@example.test',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'e2e-Local-Only-Pass-1!',
  // Test-only authenticator secret (base32), so E2E can pass the 2FA step. Never used for
  // a real account: the user exists only in local/CI test databases.
  totpSecret: 'KRSXG5CTMVRXEZLUKN2XAZLSKNSWG4TF', // gitleaks:allow — fixture for a throwaway test account
}

/**
 * Seeds a test user for e2e admin tests.
 */
export async function seedTestUser(): Promise<void> {
  const payload = await getPayload({ config })

  // Delete existing test user if any
  await payload.delete({
    collection: 'users',
    where: {
      email: {
        equals: testUser.email,
      },
    },
  })

  // Create fresh test user
  await payload.create({
    collection: 'users',
    data: { ...testUser, role: 'superAdmin' },
    overrideAccess: true,
  })
}

/**
 * Cleans up test user after tests
 */
export async function cleanupTestUser(): Promise<void> {
  const payload = await getPayload({ config })

  await payload.delete({
    collection: 'users',
    where: {
      email: {
        equals: testUser.email,
      },
    },
  })
}
