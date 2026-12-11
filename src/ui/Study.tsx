import { useState } from 'react';
import { readJSON, writeJSON } from '../core/storage';
import { Card, Icon } from './kit';
import { useStore } from './store';

// Usability study mode (?study=1): scripted tasks with timing, then the System Usability Scale (SUS).
const TASKS = [
  'מצאו את הפריט הקריטי הראשון בלוח הבקרה ופתחו אותו.',
  'בתור רפרנט: אשררו פריט אחד ב"העבודה שלי".',
  'מצאו פריט שמחכה להכרעה ואת מועד ההכרעה שלו.',
  'פתחו את אשף כרטיס המדידה והגיעו לשלב "סט מדדים".',
  'מצאו בחוקים שנכנסו לתוקף חוק שבו "הכלי עבד אבל המטרה לא הושגה".',
];
const SUS = [
  'אני חושב/ת שארצה להשתמש במערכת הזו לעתים קרובות.', 'מצאתי את המערכת מסובכת שלא לצורך.', 'המערכת הייתה קלה לשימוש.',
  'אצטרך עזרה של איש טכני כדי להשתמש במערכת.', 'הפונקציות השונות במערכת משולבות היטב.', 'יש במערכת יותר מדי חוסר עקביות.',
  'רוב האנשים ילמדו להשתמש במערכת מהר מאוד.', 'המערכת מסורבלת מאוד לשימוש.', 'הרגשתי בטוח/ה מאוד בשימוש במערכת.', 'הייתי צריך/ה ללמוד הרבה לפני שיכולתי להשתמש במערכת.',
];
export const STUDY_KEY = 'l360.study';
export interface StudyResult { t: string; role: string; durations: number[]; sus?: number }

export const susScore = (a: number[]) => a.reduce((s, v, i) => s + (i % 2 === 0 ? v - 1 : 5 - v), 0) * 2.5;

export function Study() {
  const { me, log } = useStore();
  const [i, setI] = useState(0);
  const [start, setStart] = useState(() => Date.now());
  const [durations, setDurations] = useState<number[]>([]);
  const [answers, setAnswers] = useState<number[]>(Array(10).fill(0));
  const [done, setDone] = useState<number | null>(null);
  if (done !== null) return <Card title="תודה!" className="no-print"><p>ציון SUS: <b className="num">{done}</b> (מתוך 100). התוצאה נשמרה בדפדפן הזה ומופיעה במסך הניהול.</p></Card>;
  if (i < TASKS.length) return (
    <Card className="no-print" title={`מצב מחקר · משימה ${i + 1} מתוך ${TASKS.length}`} aside={<button className="sm" onClick={() => {
      setDurations((d) => [...d, Math.round((Date.now() - start) / 1000)]); log('study', 'study_task_done', String(i + 1)); setI(i + 1); setStart(Date.now());
    }}><Icon name="check" />סיימתי</button>}>
      <p style={{ margin: 0 }}>{TASKS[i]}</p>
    </Card>
  );
  return (
    <Card className="no-print" title="שאלון שימושיות (SUS)" sub="1 = מאוד לא מסכים/ה · 5 = מאוד מסכים/ה">
      <ol style={{ paddingInlineStart: 20 }}>
        {SUS.map((q, k) => (
          <li key={k} style={{ marginBottom: 10 }}>
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend>{q}</legend>
              <div className="chips">{[1, 2, 3, 4, 5].map((v) => (
                <label key={v} className="chip"><input type="radio" name={`sus${k}`} checked={answers[k] === v} onChange={() => setAnswers((a) => a.map((x, j) => (j === k ? v : x)))} /> {v}</label>
              ))}</div>
            </fieldset>
          </li>
        ))}
      </ol>
      <button disabled={answers.some((a) => !a)} onClick={() => {
        const sus = susScore(answers);
        const list = readJSON<StudyResult[]>(STUDY_KEY, []);
        list.push({ t: new Date().toISOString(), role: me.role, durations, sus });
        writeJSON(STUDY_KEY, list);
        setDone(sus);
      }}>שליחת השאלון</button>
    </Card>
  );
}
