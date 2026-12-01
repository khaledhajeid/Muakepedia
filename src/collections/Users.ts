import type { Access, CollectionConfig } from 'payload'

/**
 * Interim access until roles land in P1-02: only signed-in staff can read or manage users.
 * Public self-registration is closed; the first account can only be created through
 * Payload's create-first-user flow while the table is empty.
 */
const signedIn: Access = ({ req }) => Boolean(req.user)

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'مستخدم', plural: 'المستخدمون' },
  admin: {
    useAsTitle: 'email',
  },
  auth: true,
  access: {
    create: signedIn,
    read: signedIn,
    update: signedIn,
    delete: signedIn,
  },
  fields: [
    // Email added by default
    // Add more fields as needed
  ],
}
