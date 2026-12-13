import { useEffect, useRef, useState } from 'react';
import { Card, Icon, PageHead, StatusBadge, Term } from '../kit';
import { DECISION_SLA } from '../../config/decisions';
import { useStore } from '../store';

const BASE = import.meta.env.BASE_URL;
const SRC = { mp4: `${BASE}media/tutorial.mp4`, webm: `${BASE}media/tutorial.webm`, vtt: `${BASE}media/tutorial.he.vtt`, poster: `${BASE}media/tutorial-poster.jpg` };

/** Tutorial video with Hebrew captions (on by default) and a text transcript below it in the guide. */
export function TutorialVideo({ onPlay }: { onPlay?: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const tr = v.textTracks?.[0];
    if (tr) tr.mode = 'showing';
    // Chapter links in the transcript seek this player.
    const seek = (e: Event) => { v.currentTime = (e as CustomEvent<number>).detail; v.focus(); void v.play().catch(() => undefined); };
    window.addEventListener('l360:seek', seek);
    return () => window.removeEventListener('l360:seek', seek);
  }, []);
  if (missing) return <div className="video" style={{ display: 'grid', placeItems: 'center', color: '#fff', padding: 20, textAlign: 'center' }}>הסרטון לא נטען. אפשר לקרוא את התמלול המלא בעמוד "סרטון ומדריך".</div>;
  return (
    <div className="video-wrap">
      <video ref={ref} className="video" controls preload="metadata" poster={SRC.poster} playsInline onPlay={onPlay} onError={() => setMissing(true)}
        aria-label="סרטון הדרכה: היכרות עם Legislation 360 (כשתי דקות וחצי, עם כתוביות בעברית)">
        <source src={SRC.webm} type="video/webm" />
        <source src={SRC.mp4} type="video/mp4" onError={() => setMissing(true)} />
        <track kind="captions" srcLang="he" label="עברית" src={SRC.vtt} default />
      </video>
    </div>
  );
}

// [title, transcript, start in seconds — from the narration timings]
const CHAPTERS: [string, string, number][] = [
  ['לוח הבקרה', 'שלושה מספרים פותחים את היום: כמה ימים נשארו עד ההנחה על שולחן הכנסת, כמה פריטים חסומים בחסימה קריטית, וכמה מהפריטים אושררו היום. מתחתם — "דורש החלטה היום": מה חוסם, מה הפעולה ומי האחראי.', 17.6],
  ['העבודה שלי', 'כל אחד רואה רק את מה שעליו: חריגים, משימות ואשרור יומי. כל פעולה אפשר לבטל מיד בהודעה שמופיעה בתחתית המסך.', 38],
  ['כל הפריטים ודף הפריט', 'הטבלה לקריאה בלבד, עם מיון, סינון ובחירת עמודות. עריכה נעשית בדף הפריט או בעריכה מהירה, כדי שלא יקרו שינויים בטעות.', 50],
  ['תיאומים ולוח זמנים', 'מי מאשר, מי מתנגד ומי לא הגיב, ואילו מחלוקות מחכות להכרעה. לוח הזמנים מציג אבני דרך מול המועד המקורי, היום ותאריך ההנחה.', 68.6],
  ['מדידת אפקטיביות', 'לפני תזכיר: שער מדידה 1 — מטרה, מדד מוצע, כלי או יעד, מקור נתונים ואחראי. לפני ההנחה: שער 2 — כרטיס מדידה מלא. אחרי התחילה: תצפיות ב-12, 24 ו-36 חודשים, ואבחנה בין בעיית יישום לבעיית לוגיקה.', 81.9],
  ['אשף כרטיס המדידה', 'שבעה שלבים לפי תפיסת המדידה של יחידת ה-CDO: זיהוי, לוגיקת התערבות, סט מדדים (מכלי ליעד), מידתיות, תוכנית ניטור, הבטחת איכות והחזר השקעה. התוצאה: כרטיס להדפסה ו-JSON למערכת מדדין.', 107.7],
];

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function Guide() {
  const { log, me } = useStore();
  return (
    <>
      <PageHead eyebrow="עזרה" title="סרטון ומדריך" lede="שתי דקות וחצי על המערכת, ואחריהן התמלול המלא בפרקים. הכתוביות בעברית מופעלות כברירת מחדל." />
      <div className="grid c2">
        <Card title="סרטון ההדרכה"><TutorialVideo onPlay={() => log('guide', 'video_play')} /></Card>
        <Card title="פרקי הסרטון (תמלול)">
          <ol style={{ paddingInlineStart: 20, margin: 0 }}>
            {CHAPTERS.map(([h, p, t]) => (
              <li key={h} style={{ marginBottom: 10 }}>
                <button type="button" className="link-btn" onClick={() => window.dispatchEvent(new CustomEvent('l360:seek', { detail: t }))} title={`מעבר ל-${fmtTime(t)} בסרטון`}>
                  <span className="num">{fmtTime(t)}</span> <b>{h}.</b>
                </button> {p}
              </li>
            ))}
          </ol>
        </Card>
      </div>
      <Card id="decisions-guide" title="החלטות החוברת — מי עושה מה">
        <p className="muted small">כל החלטה עוברת ארבעה שלבים. המערכת סופרת ימים קלנדריים בכל שלב ומסמנת סבב הערות שעבר מועדו: {DECISION_SLA.round1Days} ימים בסבב הראשון, {DECISION_SLA.round2Days} בסבבים הבאים.</p>
        <ol className="list">
          <li><StatusBadge domain="dstage" value="received" /><div className="grow"><b>משרד האוצר</b> מגיש החלטה חדשה (מספר, חוברת, עמוד, מסלול, תאריך התזכיר ומספר העמודים). אחר כך ההחלטה מופיעה אצלכם במסך "ממתינות לתשובתכם" כשהיא חוזרת אליכם.</div></li>
          <li><StatusBadge domain="dstage" value="distributed" /><div className="grow"><b>מתכלל חוק ההסדרים</b> קובע מורכבות, משייך רפרנט ומפיץ. ההפצה פותחת סבב הערות.</div></li>
          <li><StatusBadge domain="dstage" value="awaiting_treasury" /><div className="grow"><b>הרפרנט</b> רואה את ההחלטה ב"העבודה שלי" עם מועד המענה, ולוחץ "הערות נשלחו לאוצר" כשסיים.</div></li>
          <li><StatusBadge domain="dstage" value="distributed" label="סבב נוסף" /><div className="grow"><b>משרד האוצר</b> לוחץ "תשובות האוצר התקבלו" ומצרף הערה. זה פותח סבב נוסף לרפרנט. המתכלל יכול גם לסיים טיפול.</div></li>
          <li><StatusBadge domain="dstage" value="done" /><div className="grow"><b>בסיום</b> מזינים את מספר העמודים שהוגש לממשלה, ו<b>יחידת ה-CDO</b> ממלאת את <Term k="anchors">כרטיס ארבעת העוגנים</Term> של ההחלטה.</div></li>
        </ol>
        <p className="small"><a href="#/decisions">לרשימת ההחלטות</a>{me.role !== 'treasury' && <> · <a href="#/decisions-analysis">לניתוח התהליך</a></>}</p>
      </Card>
      <Card title="שלושה עקרונות">
        <ul className="list">
          <li><Icon name="check" /><div className="grow"><b>מחושב, לא מנוחש.</b> כל מספר במערכת מחושב מהנתונים בכלל קבוע שמופיע ב<a href="#/metrics">מילון המדדים</a>. הצעות של מנוע ה-AI נכנסות רק אחרי אישור של אדם.</div></li>
          <li><Icon name="check" /><div className="grow"><b>מדידת הכלי מול מדידת היעד.</b> <span><Term k="tool">מדדי כלי</Term> שואלים אם החוק יושם; <Term k="goal">מדדי יעד</Term> שואלים אם המטרה הושגה. צריך את שניהם.</span></div></li>
          <li><Icon name="check" /><div className="grow"><b>ערך חסר מסומן, לא מומצא.</b> ערך בסיס שלא נמדד מסומן "יש למדוד". ערך מיובא שומר את הערך המקורי ואת המקור, ותאריך חשוד מסומן ולא מתוקן.</div></li>
        </ul>
      </Card>
    </>
  );
}
