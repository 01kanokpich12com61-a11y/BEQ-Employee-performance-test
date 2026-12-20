import { requireFull } from '@/lib/auth';
import { q } from '@/lib/db';
import { bkkToday } from '@/lib/util';
import HolidaysClient from './HolidaysClient';

export const dynamic = 'force-dynamic';

export default async function HolidaysPage() {
  await requireFull();
  const rows = await q("SELECT d::text AS d, name FROM holidays WHERE d >= (now() AT TIME ZONE 'Asia/Bangkok')::date - 400 ORDER BY d");
  return <HolidaysClient holidays={rows} today={bkkToday()} />;
}
