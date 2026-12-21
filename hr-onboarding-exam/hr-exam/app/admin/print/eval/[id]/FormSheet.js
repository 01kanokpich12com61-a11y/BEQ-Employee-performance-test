import '@fontsource/sarabun/400.css';
import '@fontsource/sarabun/700.css';
import './print.css';
import { thDate } from '@/lib/util';
import { EVAL_STAGES } from '@/lib/evaluation';
import { formValues, roundIndex } from '@/lib/evalForm';
import FormBox, { boxStyle } from '@/components/FormBox';
import PrintBar from './PrintBar';

// The company's uploaded PDF form, with this employee's data printed in the boxes HR placed.
export default function FormSheet({ emp, rows, form, stageParam }) {
  const stage = EVAL_STAGES.includes(Number(stageParam)) ? Number(stageParam) : (rows.at(-1)?.stage || 7);
  const values = formValues({ emp, rows, stage, thDate });
  const p0 = form.pages[0];
  return (
    <div className="pf-root">
      <style>{`@page { size: ${p0.w}pt ${p0.h}pt; margin: 0; }`}</style>
      <PrintBar stages={EVAL_STAGES} stage={stage} id={emp.id} usingForm />
      {form.pages.map((p, i) => (
        <section key={i} className="ff-page" style={{ width: `${p.w}pt`, height: `${p.h}pt` }}>
          <img src={`/api/admin/eval-form/page/${i}?v=${form.v}`} alt="" />
          {form.fields.filter((f) => f.page === i).map((f) => (
            <div key={f.key} className="ff-box" style={boxStyle(f.step ? { ...f, y: f.y + f.step * roundIndex(stage) } : f)}><FormBox f={f} value={values[f.key]} /></div>
          ))}
        </section>
      ))}
    </div>
  );
}
