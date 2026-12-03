import 'server-only';

import { listLecturers, listPositions, MAX_PAGE } from '@/lib/backend/api';
import type { Lecturer, Position } from '@/types/backend';

export interface Chair {
  lecturer: Lecturer;
  position: Position;
}

/** Local date as YYYY-MM-DD, the format of position dates */
export function isoDay(date = new Date()): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

/**
 * Who holds the department chair position on `day`, by department. The chair is whoever holds the
 * position (the backend makes them `executive`); positions are read per lecturer, as the API offers them.
 */
export async function chairsByDepartment(day = isoDay()): Promise<Map<number, Chair[]>> {
  const lecturers = await listLecturers({ is_active: true, limit: MAX_PAGE });
  const held = await Promise.all(
    lecturers.items.map(async (lecturer) => ({
      lecturer,
      positions: (await listPositions(lecturer.lecturer_id).catch(() => null))?.items ?? [],
    }))
  );
  const chairs = new Map<number, Chair[]>();
  for (const { lecturer, positions } of held) {
    for (const position of positions) {
      const current =
        position.position === 'dept_chair' &&
        position.department_id !== null &&
        position.start_date <= day &&
        (position.end_date === null || position.end_date >= day);
      if (current)
        chairs.set(position.department_id!, [...(chairs.get(position.department_id!) ?? []), { lecturer, position }]);
    }
  }
  return chairs;
}
