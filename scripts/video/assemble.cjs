// Assemble raw scene clips + narration into tutorial.{mp4,webm}, tutorial.he.vtt and tutorial-poster.jpg.
const fs = require('fs');
const { execSync } = require('child_process');
const DIR = __dirname, OUT = process.argv[2];
// SET=decisions → the booklet-decisions tutorial (audio-decisions/, raw-decisions/, decisions.* outputs).
const SET = process.env.SET || 'tutorial';
const AUD = SET === 'tutorial' ? `${DIR}/audio` : `${DIR}/audio-${SET}`;
const RAW = SET === 'tutorial' ? `${DIR}/raw` : `${DIR}/raw-${SET}`;
const NAME = SET === 'tutorial' ? 'tutorial' : `tutorial-${SET}`;
const LEAD = 0.3; // narration starts 0.3 s into each scene
const sh = (c) => execSync(c, { stdio: ['ignore', 'ignore', 'inherit'] });

const TEXT_TUTORIAL = [
  'ברוכים הבאים ל-Legislation 360. זו מערכת אחת שמלווה כל פרק בחוק ההסדרים: מההחלטה בחוברת המחליטים, דרך התיאומים וההבניה, ועד השאלה החשובה מכולן — האם החוק השיג את מה שרצינו. בשלוש דקות נעבור על המסכים המרכזיים.',
  'היום נפתח בלוח הבקרה. שלושה מספרים: כמה ימים נשארו עד ההנחה על שולחן הכנסת, כמה פריטים חסומים בחסימה קריטית, ומה שיעור האשרור היום. מתחתם, "דורש החלטה היום": מה חוסם, מה הפעולה, ומי האחראי. כל מספר לחיץ, ומוביל לפריטים שמאחוריו.',
  'במסך "העבודה שלי" כל אחד רואה רק את מה שעליו: חריגים, משימות, ואשרור יומי בלחיצה אחת. כל שינוי אפשר לבטל מיד, מההודעה שמופיעה בתחתית המסך.',
  'טבלת כל הפריטים מיועדת לקריאה: מיון, סינון ובחירת עמודות. העריכה עצמה נעשית בדף הפריט, כדי שלא יקרו שינויים בטעות. בדף הפריט רואים את שלב ההליך, החריגים, האנשים, אבני הדרך והתיאומים — וכל שינוי נרשם ביומן, ברמת השדה.',
  'מסך התיאומים מראה מי מאשר, מי מתנגד ומי עוד לא הגיב, ואילו מחלוקות מחכות להכרעה. לוח הזמנים מציג כל אבן דרך מול המועד המקורי, מול היום, ומול תאריך ההנחה.',
  'ועכשיו, מדידת האפקטיביות. העיקרון פשוט: מדידת הכלי שואלת אם החוק יושם; מדידת היעד שואלת אם המטרה הושגה. צריך את שניהם. לפני התזכיר — שער מדידה ראשון. לפני ההנחה — כרטיס מדידה מלא. ואחרי התחילה — תצפיות ב-12, 24 ו-36 חודשים. בכל גרף שלושה קווים: הצלחה, כישלון, ויעד.',
  'אשף כרטיס המדידה מוביל בשבעה שלבים: זיהוי הפעילות, לוגיקת ההתערבות, סט מדדים מהכלי אל היעד, מידתיות, תוכנית ניטור, הבטחת איכות, והחזר השקעה. ערך בסיס שלא נמדד מסומן "יש למדוד", ולא ממציאים אותו. בסוף מקבלים כרטיס להדפסה, וקובץ למערכת מדדין.',
  'זהו. כל מספר במערכת מחושב מהנתונים, לפי כלל שמופיע במילון המדדים, והצעות אוטומטיות נכנסות רק אחרי אישור של אדם. המדריך המלא והמילון זמינים תמיד בתפריט. בהצלחה.',
];
const CHAPTER_TUTORIAL = ['פתיחה', 'לוח הבקרה', 'העבודה שלי', 'כל הפריטים ודף הפריט', 'תיאומים ולוח זמנים', 'מדידת אפקטיביות', 'אשף כרטיס המדידה', 'סיכום'];

// Narration of the decisions tutorial (voice "Itamar", ElevenLabs eleven_v4), one clip per scene.
const TEXT_DECISIONS = [
  'בסרטון הזה נעבור על החלטות החוברת של חוק ההסדרים: איך כל החלטה עוברת מהאוצר לייעוץ וחקיקה ובחזרה, איך עומדים ביעדי הזמן, ואיך יחידת ה-CDO מודדת את האפקטיביות שלה.',
  'במסך "החלטות ושלבים" רואים כל החלטה: מספר, חוברת ועמוד, מסלול — התייעלות פיסקלית או תוכנית כלכלית — רמת מורכבות, השלב הנוכחי, וכמה ימים היא נמצאת בו. המספרים שבראש המסך לחיצים, ומסננים את הרשימה.',
  'בדף ההחלטה רואים את ארבעת השלבים, ואת הימים בכל שלב. יעדי הזמן: יום עבודה אחד מהפצת התזכיר ועד ההפצה לרפרנט, ארבעה ימים לסבב ההערות הראשון, ושלושה ימים לכל סבב נוסף. כל איחור מסומן במילים, ולא רק בצבע.',
  'מתכלל חוק ההסדרים משייך רפרנט ומפיץ. ההחלטה מופיעה אצל הרפרנט במסך "העבודה שלי", עם מועד המענה. כשהוא מסיים, הרפרנט שולח הערות לאוצר — או מסמן "סיום טיפול", כשאין צורך בסבב נוסף.',
  'נציגי משרד האוצר רואים את מה שרלוונטי להם: קודם כל, ההחלטות שממתינות לתשובתם. תשובה של האוצר פותחת סבב הערות נוסף לרפרנט. הם רואים גם את כרטיס המדידה, לצפייה בלבד.',
  'ליחידת ה-CDO יש מסך משלה: כרטיסי מדידה. לכל החלטה מופיע הצעד הבא — פתיחת כרטיס, הגדרת מדדים, או כרטיס הסבר. הכרטיס בנוי על ארבעה עוגנים — שירות, אימפקט, כלכלי ומדיניות — עם שומרים שמונעים ציון מטעה.',
  'מסך הניתוח מראה למנהלים איפה הזמן הולך: כמה זמן בכל שלב, האם עומדים ביעדים, מה קורה להיקף העמודים מההחלטה ועד ההגשה לממשלה, וכמה החלטות כבר מכוסות במדידה.',
  'ולבסוף, מאגר חוקי ההסדרים לאורך השנים: החוקים הקודמים, תובנות לפי נושא, וחיפוש בפרקים — וכל שורה עם המקור שלה. כך אפשר לבחון את ההחלטות של היום מול מה שכבר נעשה. בהצלחה.',
];
const CHAPTER_DECISIONS = ['פתיחה', 'החלטות ושלבים', 'דף ההחלטה ויעדי הזמן', 'הפצה ומענה הרפרנט', 'משרד האוצר', 'כרטיסי מדידה (CDO)', 'ניתוח התהליך', 'חוקי ההסדרים לאורך השנים'];
const TEXT = SET === 'decisions' ? TEXT_DECISIONS : TEXT_TUTORIAL;
const CHAPTER = SET === 'decisions' ? CHAPTER_DECISIONS : CHAPTER_TUTORIAL;

const probe = (f) => Number(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${f}`).toString());
const parts = [];
const cues = [];
const chapters = [];
let t = 0;
for (let i = 0; i < TEXT.length; i++) {
  const meta = JSON.parse(fs.readFileSync(`${RAW}/s${i}.json`, 'utf8'));
  const audio = `${AUD}/s${i}.mp3`;
  const ad = probe(audio);
  const len = Math.max(meta.dur, ad + LEAD + 0.4);
  const part = `${RAW}/p${i}.mp4`;
  // trim the page-load lead-in, hold the last frame if short, add narration with a short lead
  sh(`ffmpeg -y -ss ${meta.offset.toFixed(3)} -i ${RAW}/s${i}.webm -i ${audio} -filter_complex ` +
    `"[0:v]fps=30,scale=1280:720,tpad=stop_mode=clone:stop_duration=3,trim=duration=${len.toFixed(3)},setpts=PTS-STARTPTS[v];` +
    `[1:a]adelay=${LEAD * 1000}|${LEAD * 1000},apad,atrim=duration=${len.toFixed(3)},aresample=48000[a]" ` +
    `-map "[v]" -map "[a]" -c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -c:a aac -b:a 128k ${part}`);
  parts.push(part);
  chapters.push([t, CHAPTER[i]]);
  // captions: split by sentence, time proportional to length within the narration span
  const sentences = TEXT[i].split(/(?<=[.:;])\s+/).flatMap((s) => (s.length > 90 ? s.split(/(?<=,)\s+/) : [s]));
  const total = sentences.reduce((n, s) => n + s.length, 0);
  let st = t + LEAD;
  for (const s of sentences) {
    const d = (s.length / total) * ad;
    cues.push([st, st + d, s]);
    st += d;
  }
  t += len;
}
fs.writeFileSync(`${RAW}/list.txt`, parts.map((p) => `file '${p}'`).join('\n'));
sh(`ffmpeg -y -f concat -safe 0 -i ${RAW}/list.txt -c copy -movflags +faststart ${OUT}/${NAME}.mp4`);
sh(`ffmpeg -y -i ${OUT}/${NAME}.mp4 -c:v libvpx-vp9 -b:v 0 -crf 38 -row-mt 1 -deadline good -cpu-used 4 -c:a libopus -b:a 96k ${OUT}/${NAME}.webm`);
sh(`ffmpeg -y -ss 3 -i ${OUT}/${NAME}.mp4 -frames:v 1 -q:v 3 ${OUT}/${NAME}-poster.jpg`);

const ts = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = (s % 60).toFixed(3).padStart(6, '0'); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x}`; };
fs.writeFileSync(`${OUT}/${NAME}.he.vtt`, 'WEBVTT\n\n' + cues.map(([a, b, s], k) => `${k + 1}\n${ts(a)} --> ${ts(b)}\n${s}\n`).join('\n'));
fs.writeFileSync(`${OUT}/${NAME}.chapters.json`, JSON.stringify(chapters.map(([s, title]) => ({ start: Math.round(s * 10) / 10, title }))));
console.log('total', t.toFixed(1), 's');
