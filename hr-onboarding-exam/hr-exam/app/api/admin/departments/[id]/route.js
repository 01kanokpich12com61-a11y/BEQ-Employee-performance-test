import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { q } from '@/lib/db';
import { cleanIds } from '@/lib/graders';
import { renameDepartment, deleteDepartment, addRound, setCycle, addQuarter, addStage } from '@/lib/departments';

export async function PUT(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  const b = await body(req);
  try {
    if (b.action === 'add_round') return ok(await addRound(Number(id), b.audience));
    if (b.action === 'rename') return ok(await renameDepartment(Number(id), b.name));
    if (b.action === 'cycle') return ok(await setCycle(Number(id), b.cycle, b.audience));
    if (b.action === 'add_quarter') return ok(await addQuarter(Number(id), b));
    if (b.action === 'add_stage') return ok(await addStage(Number(id), b.day));
    if (b.action === 'graders') { await q('UPDATE departments SET graders=$2 WHERE id=$1', [Number(id), cleanIds(b.graders)]); return ok(); }
    if (b.action === 'sup1' || b.action === 'sup2') { await q(`UPDATE departments SET ${b.action}=$2 WHERE id=$1`, [Number(id), cleanIds(b.graders)]); return ok(); }
    return bad('ไม่รู้จักคำสั่งนี้');
  } catch (e) { return bad(e.message); }
}

export async function DELETE(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  try { return ok({ deleted: await deleteDepartment(Number(id)) }); } catch (e) { return bad(e.message); }
}
