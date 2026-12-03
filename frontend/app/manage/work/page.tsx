import { redirect } from 'next/navigation';

/** The yearly work page was removed (#395): its lines are on the sheets and the summary */
export default function WorkPage() {
  redirect('/manage/summary');
}
