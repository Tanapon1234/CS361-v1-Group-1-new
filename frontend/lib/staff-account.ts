import { isAdmin, isStaffOnly } from '@/lib/auth/permissions';
import { listUserRoles } from '@/lib/backend/api';
import type { Me } from '@/types/backend';

/**
 * Whether this person is department staff (เจ้าหน้าที่), who has no academic profile: no positions,
 * no academic data, no photo or CV. Known for yourself from your roles, and for others by an admin
 * from the granted roles (only an admin may read those). Anyone else sees a lecturer.
 */
export async function isStaffAccount(lecturerId: string, me: Me | null): Promise<boolean> {
  if (!me) return false;
  if (me.lecturer.lecturer_id === lecturerId) return isStaffOnly(me);
  if (!isAdmin(me)) return false;
  const roles = await listUserRoles().catch(() => null);
  return !!roles?.items.some((row) => row.lecturer_id === lecturerId && row.role === 'staff');
}
