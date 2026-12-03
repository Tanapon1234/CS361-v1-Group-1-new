'use server';

import { backend } from '@/lib/backend/client';
import { attempt, requiredText, type ActionState } from '@/lib/backend/form';

// --- roles an admin grants in the app: admin (executive, reviewer and staff are not grants) ---

export async function grantUserRole(_: ActionState, form: FormData): Promise<ActionState> {
  return attempt(
    () =>
      backend('POST', '/user-roles', {
        body: { lecturer_id: requiredText(form, 'lecturer_id'), role: requiredText(form, 'role') },
      }),
    'กำหนดบทบาทแล้ว'
  );
}

/** The backend's refusals, in the page's language */
const REVOKE_MESSAGES: [RegExp, string][] = [
  [/last admin/i, 'ถอนไม่ได้: ต้องมีผู้ดูแลระบบอย่างน้อย 1 คน'],
  [/your own/i, 'ถอนบทบาทผู้ดูแลระบบของตัวเองไม่ได้ ให้ผู้ดูแลระบบคนอื่นถอนให้'],
];

export async function revokeUserRole(lecturerId: string, role: string): Promise<ActionState> {
  const state = await attempt(() => backend('DELETE', `/user-roles/${lecturerId}/${role}`), 'ถอนบทบาทแล้ว');
  if (state && !state.ok) {
    const known = REVOKE_MESSAGES.find(([pattern]) => pattern.test(state.message));
    if (known) return { ok: false, message: known[1] };
  }
  return state;
}
