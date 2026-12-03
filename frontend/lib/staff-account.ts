import { isStaffOnly } from '@/lib/auth/permissions';
import { getLecturer } from '@/lib/backend/api';
import type { Me } from '@/types/backend';

/**
 * Whether this account is department staff (เจ้าหน้าที่, `kind = 'staff'`, #399), who has no
 * academic profile: no positions, no academic data, no photo or CV.
 */
export async function isStaffAccount(lecturerId: string, me: Me | null): Promise<boolean> {
  if (!me) return false;
  if (me.lecturer.lecturer_id === lecturerId) return isStaffOnly(me);
  const account = await getLecturer(lecturerId).catch(() => null);
  return account?.kind === 'staff';
}
