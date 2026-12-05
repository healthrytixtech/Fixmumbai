import { getServerSession, type UserSession } from '@/lib/auth';

const ADMIN_ROLES = ['AUTHORITY_ADMIN', 'SUPER_ADMIN'];

/** The signed-in admin, or null. Same rule as the admin layout and report PATCH/DELETE. */
export async function getAdminSession(): Promise<UserSession | null> {
  const session = await getServerSession();
  return session && ADMIN_ROLES.includes(session.role) ? session : null;
}
