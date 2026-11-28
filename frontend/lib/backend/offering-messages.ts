import type { ActionState } from '@/components/manage/action-form';

/** The backend answers in English; these are the messages a person can run into with teaching offerings */
const MESSAGES: [string, string][] = [
  ['already claimed by another line', 'การเปิดสอนนี้ถูกใช้ในรายการอื่นแล้ว ถอดออกจากรายการนั้นก่อน หรือเลือกอันอื่น'],
  ['must confirm this offering', 'อาจารย์เจ้าของต้องยืนยันการเปิดสอนนี้ก่อน จึงจะนำมาใช้ในรายการได้'],
  ['is in academic year', 'การเปิดสอนนี้อยู่คนละปีการศึกษากับรอบของใบนี้'],
  ['claim a course you taught yourself', 'ใช้ได้เฉพาะวิชาที่เจ้าของใบสอนเอง'],
  ['already has this course and section in this term', 'มีวิชานี้ ตอนเรียนนี้ ในภาคเรียนนี้อยู่แล้ว'],
  ['claimed on a workload sheet', 'การเปิดสอนนี้ถูกใช้ในใบภาระงานอยู่ ลบไม่ได้ ให้ถอดออกจากรายการก่อน'],
  ['Remove it from its line before changing the year', 'ถอดการเปิดสอนนี้ออกจากรายการในใบก่อน จึงจะเปลี่ยนปีการศึกษาได้'],
  ['is on a sheet that is', 'การเปิดสอนนี้อยู่ในใบที่ส่งแล้ว แก้ไม่ได้'],
  ['Only the lecturer who taught it can confirm', 'เฉพาะอาจารย์เจ้าของเท่านั้นที่ยืนยันได้'],
  ['Only the lecturer, staff of their department', 'เฉพาะเจ้าของ เจ้าหน้าที่สาขาเดียวกัน หรือแอดมินที่แก้ได้'],
  ['is not a teaching offering', 'ไม่พบการเปิดสอนที่เลือก'],
];

/** Swap a known English backend message for a Thai one; anything else stays as it is */
export function thaiOfferingMessage(state: ActionState): ActionState {
  if (!state || state.ok) return state;
  const hit = MESSAGES.find(([english]) => state.message.includes(english));
  return hit ? { ok: false, message: hit[1] } : state;
}
