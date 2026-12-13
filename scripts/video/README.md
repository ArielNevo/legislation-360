# Tutorial video pipeline

The home-page video (`public/media/tutorial.*`) is generated, not hand-edited:

1. **Narration** — eight Hebrew clips (voice "Itamar", ElevenLabs `eleven_v4`), one per scene; the text is in `assemble.cjs` (`TEXT`). Save as `audio/s0.mp3 … s7.mp3` next to these scripts.
2. **Screen capture** — `node record.cjs all` against `npx vite preview --port 4180`: Playwright records one clip per scene at 1280×720 with a caption bar and a highlight ring, sized to the narration length.
3. **Assembly** — `node assemble.cjs ../../public/media` trims the page-load lead-in, lays the narration over each clip, concatenates, encodes MP4 (H.264/AAC) and WebM (VP9/Opus), writes Hebrew captions (`tutorial.he.vtt`, time-proportional per sentence) and the poster.

Data on screen is the fictional demo seed. If the UI changes, re-run steps 2–3; the narration only needs regenerating if the script changes (and then update `CHAPTERS` start times in `src/ui/screens/Guide.tsx`).

## Second video: decisions (`SET=decisions`)

The guide also shows `public/media/tutorial-decisions.*` (booklet decisions, the CDO cards desk, Treasury view, the Arrangements-Law archive). Same pipeline, selected with `SET=decisions`:

- narration in `audio-decisions/s0.mp3 … s7.mp3` (text: `TEXT_DECISIONS` in `assemble.cjs`);
- `SET=decisions node record.cjs all` (scenes `SCENES_DECISIONS`, each with its demo user) → `raw-decisions/`;
- `SET=decisions node assemble.cjs ../../public/media` → `tutorial-decisions.{mp4,webm,he.vtt,chapters.json}` and `tutorial-decisions-poster.jpg`.

Copy the start times from `tutorial-decisions.chapters.json` into `CHAPTERS_DECISIONS` in `src/ui/screens/Guide.tsx` if they change. `audio*/` and `raw*/` are gitignored.
