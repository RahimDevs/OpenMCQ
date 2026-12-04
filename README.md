<p align="center"><img src="static/logo.svg" alt="" width="96"></p>

<h1 align="center">MCQ Quiz</h1>

A clean, fast, self-hosted multiple-choice quiz app for classrooms — built with Flask and plain JavaScript, with a Bangla-first interface.

> বাংলা ইন্টারফেসের একটি ওপেন-সোর্স MCQ কুইজ অ্যাপ — টাইমার, অটো-স্কোরিং, লিডারবোর্ড ও উত্তর রিভিউসহ। ফোন, ট্যাবলেট ও কম্পিউটার — তিনটির জন্যই আলাদা লেআউট।

<p align="center">
  <img src="docs/screenshots/quiz-desktop.png" alt="Quiz on desktop" width="72%">
  <img src="docs/screenshots/quiz-phone.png" alt="Quiz on phone" width="24%">
</p>

## Features

- **Timed quiz** — the timer is based on an end time, so it doesn't drift, and the quiz submits itself when time runs out.
- **Server-side scoring** — correct answers are never sent to the browser before submission, so they can't be read from the page source.
- **Progress survives refresh** — answers and the timer are kept in the browser, so a closed tab or reload can be resumed.
- **Answers lock once chosen** — exam-style; picking an answer moves on to the next unanswered question.
- **Three layouts**
  - **Desktop:** question card with a fixed footer (buttons never move), side panel with timer, progress ring and question grid. Keyboard: `←` `→` to move, `1`–`4` to answer.
  - **Tablet:** single column, timer and submit in the top bar.
  - **Phone:** app-like screen that doesn't scroll, thumb-friendly bottom bar, swipe left/right anywhere to change question, question grid in a drag-to-close bottom sheet.
- **Submit dialog** — shows answered vs. remaining, with a shortcut to the first unanswered question.
- **Results** — score ring, grade, leaderboard rank, and a review of every question (filter: all / wrong / skipped).
- **Leaderboard** — top-3 podium, then a ranked list; ties are broken by time taken.
- **Multiple question sets** — keep several quizzes in one file and switch with an environment variable.
- **Accessible motion** — respects the "reduce motion" setting.

| Result & review | Leaderboard | Submit dialog |
|---|---|---|
| ![Result](docs/screenshots/result-desktop.png) | ![Leaderboard](docs/screenshots/leaderboard-desktop.png) | ![Submit dialog](docs/screenshots/submit-dialog.png) |

## Quick start

Requires **Python 3.9+**.

```bash
git clone <your-repo-url> mcq-quiz
cd mcq-quiz
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

Open <http://localhost:8000>. The SQLite database (`scores.db`) is created automatically on first run.

## Adding your own questions

All questions live in [`questions.json`](questions.json). Each top-level key is one quiz:

```json
{
  "web": {
    "title": "ওয়েব ডিজাইন ও HTML",
    "questions": [
      {
        "q": "IPv6 অ্যাড্রেস মোট কত বিটের হয়ে থাকে?",
        "opts": ["৩২", "৬৪", "১২৮", "২৫৬"],
        "ans": 2
      }
    ]
  }
}
```

| Field | Meaning |
|---|---|
| `title` | Shown in the top bar, start page and leaderboard. |
| `q` | Question text (plain text; HTML is shown as text, not rendered). |
| `opts` | Up to 4 options, labelled ক / খ / গ / ঘ. |
| `ans` | Index of the correct option, starting at **0** (`0` = ক, `1` = খ, `2` = গ, `3` = ঘ). |

Restart the app after editing the file.

## Configuration

| Setting | Where | Default |
|---|---|---|
| Active quiz | environment variable `QUIZ` (a key in `questions.json`) | `web` |
| Time per question | `SECONDS_PER_QUESTION` in [`app.py`](app.py) | `60` |
| Port / host | last line of [`app.py`](app.py) | `0.0.0.0:8000` |

```bash
# Run the DBMS quiz instead of the web one
QUIZ=dbms python app.py          # macOS/Linux
$env:QUIZ="dbms"; python app.py  # Windows PowerShell
```

The leaderboard is kept separately for each quiz.

**Grades:** A+ ≥ 90%, A ≥ 80%, B+ ≥ 70%, B ≥ 60%, C ≥ 50%, D below 50%.

## Deploying

`python app.py` uses Flask's built-in server, which is fine for a classroom on a local network. For anything public, run it behind a production WSGI server, for example:

```bash
pip install waitress
waitress-serve --port=8000 app:app
```

Back up `scores.db` if the scores matter to you — it is the only place they are stored.

## Project structure

```
app.py                  Flask app: routes, scoring, SQLite
questions.json          Question sets
templates/index.html    Start page, quiz, submit dialog, results
templates/leaderboard.html
static/quiz.js          Quiz logic: timer, navigation, animations, swipe, dialog
static/style.css        Design tokens and the desktop / tablet / phone layouts
static/robots.txt
docs/screenshots/       Images used in this README
```

## API

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/submit` | Body `{ "name": str, "answers": [int \| null, ...], "seconds": int }`. Returns score, grade, rank and the answer key. |
| `GET` | `/api/leaderboard` | Top 100 scores for the active quiz as JSON. |

## Contributing

Issues and pull requests are welcome. Some ideas:

- An admin page for editing questions
- Shuffling questions and options
- Export scores to CSV
- More languages for the interface

Please keep the interface fast and dependency-free (no front-end build step), and check your change on phone, tablet and desktop widths.

## License

[MIT](LICENSE) © 2026 Abdur Rahim
