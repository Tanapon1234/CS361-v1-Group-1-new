import { AGG_LABEL, POSITION_LABEL, UNIT_LABEL, formatNumber } from '@/lib/backend/labels';
import type { RubricItem } from '@/types/backend';

/** One line describing how an item is scored: weight, unit and student tier */
export function itemSummary(item: RubricItem): string {
  const weight =
    item.weight_mode === 'fixed'
      ? `น้ำหนัก ${formatNumber(item.weight)}`
      : `${item.assessor_position ? POSITION_LABEL[item.assessor_position] : ''} ให้ค่า ${formatNumber(item.weight_min)}–${formatNumber(item.weight_max)}${item.range_basis === 'points' ? ' คะแนน' : ''}`;
  const divisor = item.unit_divisor !== 1 ? ` ÷ ${formatNumber(item.unit_divisor)}` : '';
  const tier =
    item.tier_min !== null || item.tier_max !== null
      ? ` · นศ. ${item.tier_min ?? 0}–${item.tier_max ?? '∞'}`
      : '';
  return `${weight} · ต่อ${UNIT_LABEL[item.unit]}${divisor}${tier}`;
}

/** Thai names of what a line asks for: the entry columns plus the rubric's extra fields */
const FIELD_LABEL: Record<string, string> = {
  title: 'ชื่อเรื่อง',
  course_code: 'รหัสวิชา',
  section_no: 'ตอนเรียน',
  student_count: 'จำนวนนักศึกษา',
  credits: 'หน่วยกิตสอน',
  hours: 'จำนวนชั่วโมง',
  quartile: 'ควอไทล์ของวารสาร',
};

/** The rules of an item beyond its scoring line, each as a short phrase for the criteria page */
export function itemRules(item: RubricItem): string[] {
  const rules: string[] = [];
  if (item.weight_mode === 'ranged' && item.assessment_agg !== 'none') rules.push(AGG_LABEL[item.assessment_agg]);
  if (item.uses_participation) rules.push('คิดตามสัดส่วนการมีส่วนร่วม (%)');
  if (item.counts_teaching_credit) rules.push('นับเป็นหน่วยกิตสอน');
  if (item.once_per_round) rules.push('ได้ครั้งเดียวต่อรอบ');
  const fields = Object.entries(item.field_schema ?? {});
  const required = fields.filter(([, spec]) => spec.required).map(([name]) => FIELD_LABEL[name] ?? name);
  const optional = fields.filter(([, spec]) => !spec.required).map(([name]) => FIELD_LABEL[name] ?? name);
  if (required.length > 0) rules.push(`ต้องกรอก ${required.join(', ')}`);
  if (optional.length > 0) rules.push(`กรอกได้ ${optional.join(', ')}`);
  return rules;
}
