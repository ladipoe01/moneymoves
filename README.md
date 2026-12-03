# MoneyMoves — Your Year in Banking, Wrapped

Spotify Wrapped for your bank account. Upload a bank statement (CSV from
OPay, PalmPay, GTBank, Access, Zenith, any bank) and get a 12-slide story of
your year: money in, money out, net saved, top categories, biggest spend,
busiest month, most frequent merchant, top contact, late-night spending,
weekend vs weekday, and a Bank Score (0–100) with a persona.

## The point: real data, not fabricated numbers

Your real story comes from **your own statement**, parsed entirely
in the browser. Upload is the only way in: there is no demo story, no
paste box, no manual totals.

- The file is read with `FileReader` and parsed by `src/lib/csv.ts` in the
  page. There is **no upload endpoint** (`grep -r "api/upload"` finds
  nothing), no fetch of file contents, nothing sent anywhere.
- Parsing auto-detects columns (date, narration, debit, credit, balance)
  across Nigerian bank export formats, handles `dd/mm/yyyy` and
  `yyyy-mm-dd` dates, `₦` symbols and comma thousand separators. If
  auto-detect fails, a manual column-map step lets you pick the columns.
- Naira (₦) default, with $ / € / £ selector. Year filter for the
  statement's year.

## Story + soundtrack

12 slides, 8 seconds each, one ease-in-out curve everywhere
(`cubic-bezier(0.65, 0, 0.35, 1)`), flat editorial design, Archivo 900 +
JetBrains Mono, own money-green palette (`#0E8A52`, never ChainWrapped's
amber), own MM monogram logo, film grain, light and dark mode from day one
(toggle in header, system preference default, persisted, no flash).

The story has a **soundtrack synthesised live with the Web Audio API**
(`src/lib/soundtrack.ts`): no audio files, no CDN, nothing copyrighted.
The mood follows the persona the statement produces:

| Persona | Sound |
| --- | --- |
| The Big Spender / The Main Character | Driving — 126 BPM, four-on-the-floor kick, bright saw pad |
| The Saver / The Steady Hand | Chill — 72 BPM, soft triangle pad, sparse plucks |
| The Night Owl | Night — 88 BPM, swung hats, smooth minor-7 chords |
| The Generous One / The Foodie / The Weekend Warrior | Warm — 102 BPM, major-7 chords, gentle arpeggio |

Intensity rises on the big moments (the biggest-spend slide opens the
filter and adds hats and bass). Sound starts only when the story starts,
never on the landing; the mute button is always visible in the story top
bar and the choice is remembered in `localStorage`. Audio stops when the
story closes or the tab is hidden.

## Bank Score

Transparent formula in `src/lib/stats.ts` (`gradeBank`):

- **Saving (40%)** — savings rate (net / total in); 20%+ saved is full marks
- **Consistency (20%)** — months with any activity, out of 12
- **Balance (20%)** — top category share of spending; under 35% is full marks
- **Discipline (20%)** — late-night share of spending; under 5% is full marks

Grade: S ≥ 85, A ≥ 70, B ≥ 55, C ≥ 40, else D. Personas: The Saver,
The Night Owl, The Generous One, The Foodie, The Main Character,
The Weekend Warrior, The Big Spender, The Steady Hand.

## Share

Final slide: **Copy share link** (encodes the score for a dynamic OG card
at `/og`) and **Download poster** (PNG export of the score card).

## Develop

```bash
npm install
npm run dev
npm run build
```

## Verify the sample numbers

The fictional sample CSV (`src/lib/sample.ts`) is a test fixture only —
it is no longer reachable from the page. `tests/sample-check.mjs` parses
it with the real parser and checks the story totals by hand:

- 26 rows · ₦2,800,000 in · ₦778,400 out · ₦2,021,600 net · biggest spend
  ₦142,000 (Jumia) · busiest month March (₦343,700 out)
