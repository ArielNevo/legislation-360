import { useEffect, useRef, useState } from 'react';
import { Card, Icon, PageHead, StatusBadge, Term } from '../kit';
import { reopenWelcome } from '../Welcome';
import { DECISION_SLA } from '../../config/decisions';
import { useStore } from '../store';

const BASE = import.meta.env.BASE_URL;
type VideoSet = 'tutorial' | 'tutorial-decisions';
const src = (n: VideoSet) => ({ mp4: `${BASE}media/${n}.mp4`, webm: `${BASE}media/${n}.webm`, vtt: `${BASE}media/${n}.he.vtt`, poster: `${BASE}media/${n}-poster.jpg` });
const LABEL: Record<VideoSet, string> = {
  tutorial: 'סרטון הדרכה: היכרות עם Legislation 360 (כשתי דקות וחצי, עם כתוביות בעברית)',
  'tutorial-decisions': 'סרטון הדרכה: החלטות החוברת, כרטיסי המדידה ומאגר חוקי ההסדרים (כשתי דקות, עם כתוביות בעברית)',
};

/** Tutorial video with Hebrew captions (on by default) and a text transcript below it in the guide. */
export function TutorialVideo({ onPlay, set = 'tutorial' }: { onPlay?: () => void; set?: VideoSet }) {
  const SRC = src(set);
  const ref = useRef<HTMLVideoElement>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const tr = v.textTracks?.[0];
    if (tr) tr.mode = 'showing';
    // Chapter links in the transcript seek this player.
    const seek = (e: Event) => {
      const d = (e as CustomEvent<{ set: VideoSet; t: number }>).detail;
      if (d.set !== set) return;
      v.currentTime = d.t; v.focus(); void v.play().catch(() => undefined);
    };
    window.addEventListener('l360:seek', seek);
    return () => window.removeEventListener('l360:seek', seek);
  }, [set]);
  if (missing) return <div className="video" style={{ display: 'grid', placeItems: 'center', color: '#fff', padding: 20, textAlign: 'center' }}>הסרטון לא נטען. אפשר לקרוא את התמלול המלא בעמוד "סרטון ומדריך".</div>;
  return (
    <div className="video-wrap">
      <video ref={ref} className="video" controls preload="metadata" poster={SRC.poster} playsInline onPlay={onPlay} onError={() => setMissing(true)}
        aria-label={LABEL[set]}>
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

// Decisions video — narration and start times as produced by scripts/video/assemble.cjs (SET=decisions).
const CHAPTERS_DECISIONS: [string, string, number][] = [
  ['פתיחה', 'החלטות החוברת של חוק ההסדרים: איך כל החלטה עוברת מהאוצר לייעוץ וחקיקה ובחזרה, איך עומדים ביעדי הזמן, ואיך יחידת ה-CDO מודדת את האפקטיביות שלה.', 0],
  ['החלטות ושלבים', 'לכל החלטה: מספר, חוברת ועמוד, מסלול, רמת מורכבות, השלב הנוכחי וכמה ימים היא בו. המספרים בראש המסך לחיצים ומסננים את הרשימה.', 13.5],
  ['דף ההחלטה ויעדי הזמן', 'ארבעת השלבים והימים בכל שלב. יום עבודה אחד מהפצת התזכיר ועד ההפצה לרפרנט, ארבעה ימים לסבב ההערות הראשון ושלושה לכל סבב נוסף. איחור מסומן במילים, לא רק בצבע.', 31.4],
  ['הפצה ומענה הרפרנט', 'המתכלל משייך רפרנט ומפיץ. הרפרנט רואה את ההחלטה ב"העבודה שלי" עם מועד המענה, ושולח הערות לאוצר או מסמן "סיום טיפול".', 49.5],
  ['משרד האוצר', 'נציגי האוצר רואים קודם את ההחלטות שממתינות לתשובתם. תשובה פותחת סבב הערות נוסף. כרטיס המדידה גלוי להם לצפייה בלבד.', 65.4],
  ['כרטיסי מדידה (CDO)', 'מסך ליחידת ה-CDO עם הצעד הבא לכל החלטה: פתיחת כרטיס, הגדרת מדדים או כרטיס הסבר. ארבעה עוגנים — שירות, אימפקט, כלכלי ומדיניות — עם שומרים שמונעים ציון מטעה.', 79.3],
  ['ניתוח התהליך', 'איפה הזמן הולך: זמן בכל שלב, עמידה ביעדים, היקף העמודים מההחלטה ועד ההגשה לממשלה, וכמה החלטות מכוסות במדידה.', 97.7],
  ['ארכיון חוקי ההסדרים', 'חיפוש בכל חוקי ההסדרים מ-1985, הצעות, פרקים, דיונים, החלטות ופסיקה, כל שורה עם המקור שלה.', 110.6],
];

function Chapters({ set, items }: { set: VideoSet; items: [string, string, number][] }) {
  return (
    <ol style={{ paddingInlineStart: 20, margin: 0 }}>
      {items.map(([h, p, t]) => (
        <li key={h} style={{ marginBottom: 10 }}>
          <button type="button" className="link-btn" onClick={() => window.dispatchEvent(new CustomEvent('l360:seek', { detail: { set, t } }))} title={`מעבר ל-${fmtTime(t)} בסרטון`}>
            <span className="num">{fmtTime(t)}</span> <b>{h}.</b>
          </button> {p}
        </li>
      ))}
    </ol>
  );
}

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function Guide() {
  const { log, me } = useStore();
  return (
    <>
      <PageHead eyebrow="עזרה" title="סרטון ומדריך" lede="שני סרטונים קצרים: היכרות עם המערכת, והחלטות החוברת עם המדידה. לכל אחד תמלול בפרקים, והכתוביות בעברית מופעלות כברירת מחדל.">
        <button className="ghost" onClick={reopenWelcome}><Icon name="sparkle" />מסך ההיכרות ובחירת תפקיד</button>
      </PageHead>
      <div className="grid c2">
        <Card title="סרטון ההדרכה"><TutorialVideo onPlay={() => log('guide', 'video_play')} /></Card>
        <Card title="פרקי הסרטון (תמלול)"><Chapters set="tutorial" items={CHAPTERS} /></Card>
      </div>
      <div className="grid c2">
        <Card title="סרטון: החלטות החוברת ומדידה"><TutorialVideo set="tutorial-decisions" onPlay={() => log('guide', 'video_play')} /></Card>
        <Card title="פרקי הסרטון (תמלול)"><Chapters set="tutorial-decisions" items={CHAPTERS_DECISIONS} /></Card>
      </div>
      <Card id="decisions-guide" title="החלטות החוברת — מי עושה מה">
        <p className="muted small">כל החלטה עוברת ארבעה שלבים. המערכת סופרת ימים בכל שלב ומסמנת חריגה מהיעד: הפצה לרפרנט תוך יום עבודה אחד מהתזכיר, ומענה בתוך {DECISION_SLA.round1Days} ימים קלנדריים בסבב הראשון ו-{DECISION_SLA.round2Days} בסבבים הבאים.</p>
        <ol className="list">
          <li><StatusBadge domain="dstage" value="received" /><div className="grow"><b>משרד האוצר</b> מגיש החלטה חדשה (מספר, חוברת, עמוד, מסלול, תאריך התזכיר ומספר העמודים). אחר כך ההחלטה מופיעה אצלכם במסך "ממתינות לתשובתכם" כשהיא חוזרת אליכם.</div></li>
          <li><StatusBadge domain="dstage" value="distributed" /><div className="grow"><b>מתכלל חוק ההסדרים</b> קובע מורכבות, משייך רפרנט ומפיץ. ההפצה פותחת סבב הערות.</div></li>
          <li><StatusBadge domain="dstage" value="awaiting_treasury" /><div className="grow"><b>הרפרנט</b> רואה את ההחלטה ב"העבודה שלי" עם מועד המענה, ולוחץ "הערות נשלחו לאוצר" כשסיים, או "סיום טיפול" כשאין צורך בסבב נוסף.</div></li>
          <li><StatusBadge domain="dstage" value="distributed" label="סבב נוסף" /><div className="grow"><b>משרד האוצר</b> לוחץ "תשובות האוצר התקבלו" ומצרף הערה. זה פותח סבב נוסף לרפרנט. הרפרנט או המתכלל יכולים גם לסיים טיפול.</div></li>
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
