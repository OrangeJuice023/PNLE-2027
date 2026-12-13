# Nursing License Reviewer – For the Boys

A PNLE-modeled, all-in-one study hub for nursing reviewees: study dashboard,
plain-English reviewers, an interactive 3D anatomy/chemistry lab, Anki-style
flashcards, timed mock exams with rationales and weakness analytics, plus a
contributor vault for group notes. Progress persists in the browser via
`localStorage`.

## Run it locally

```sh
node dev-server/server.js
```

Then open **http://localhost:8090/** in a browser.
(Any free port works via `PORT=8080 node dev-server/server.js`.)

## Deploy (Vercel)

This is a zero-build static site: import the repo in Vercel with no build
command and no output directory. There is deliberately no `package.json` —
its presence makes Vercel expect a Node server entrypoint instead of static
files. `dev-server/server.js` is only for local runs.

## Content sources

Reviewer text, flashcards, and exam questions are original study material
written for this app. Exam-structure facts (2025 Enhanced TOS, 100 items/NP,
75% + no-NP-below-60% rule, Feb/Aug cycle) and the Board Intel checklist were
synthesized from public PNLE guides — full source links live in the app's
Board Intel panel (`js/data-intel.js`).

## Layout

- `index.html` – app shell and tab layouts
- `styles.css` – light/dark theme and responsive styles
- `js/store.js` – localStorage persistence helpers
- `js/data-topics.js` – reviewer content (NP1–NP5 + foundations)
- `js/data-flashcards.js` – flashcard decks by topic
- `js/data-questions.js` – PNLE-modeled mock exam bank with rationales
- `js/viz3d.js` – Three.js 3D lab (procedural anatomy + chemistry models)
- `js/app.js` – dashboard, reader, flashcards, exams, analytics, vault
- `dev-server/server.js` – project-owned static server for local runs (the `npm start` runner)
