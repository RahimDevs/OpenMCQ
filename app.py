import json
import os
import sqlite3
from datetime import datetime

from flask import Flask, jsonify, render_template, request, send_from_directory

BASE = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE, 'scores.db')
STATIC = os.path.join(BASE, 'static')

# ── Config ────────────────────────────────────────────────
# Which question set (key in questions.json) is live. Override with env QUIZ=dbms
ACTIVE_QUIZ = os.environ.get('QUIZ', 'web')
SECONDS_PER_QUESTION = 60

with open(os.path.join(BASE, 'questions.json'), encoding='utf-8') as f:
    QUIZZES = json.load(f)

QUIZ = QUIZZES[ACTIVE_QUIZ]
QUESTIONS = QUIZ['questions']
TOTAL = len(QUESTIONS)
TIME_LIMIT = TOTAL * SECONDS_PER_QUESTION

app = Flask(__name__)


def db():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    return con


def init_db():
    with db() as con:
        con.execute('''
            CREATE TABLE IF NOT EXISTS scores (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                quiz       TEXT    NOT NULL DEFAULT 'web',
                name       TEXT    NOT NULL,
                score      INTEGER NOT NULL,
                total      INTEGER NOT NULL,
                correct    INTEGER NOT NULL,
                wrong      INTEGER NOT NULL,
                skipped    INTEGER NOT NULL,
                grade      TEXT    NOT NULL,
                seconds    INTEGER,
                created_at TEXT    NOT NULL
            )
        ''')
        cols = {r['name'] for r in con.execute('PRAGMA table_info(scores)')}
        if 'quiz' not in cols:
            con.execute("ALTER TABLE scores ADD COLUMN quiz TEXT NOT NULL DEFAULT 'web'")
        if 'seconds' not in cols:
            con.execute('ALTER TABLE scores ADD COLUMN seconds INTEGER')


init_db()


def grade_for(pct):
    for cutoff, g in ((90, 'A+'), (80, 'A'), (70, 'B+'), (60, 'B'), (50, 'C')):
        if pct >= cutoff:
            return g
    return 'D'


@app.template_filter('mmss')
def mmss(sec):
    if sec is None:
        return '—'
    return f'{sec // 60}:{sec % 60:02d}'


app.add_template_filter(ord, 'ord')


@app.route('/')
def index():
    # Send questions WITHOUT answers; the server scores the submission.
    public = [{'q': q['q'], 'opts': q['opts']} for q in QUESTIONS]
    return render_template('index.html', title=QUIZ['title'], questions=public,
                           time_limit=TIME_LIMIT)


@app.route('/api/submit', methods=['POST'])
def submit():
    data = request.get_json(silent=True) or {}
    name = str(data.get('name', '')).strip()[:60]
    answers = data.get('answers')
    if not name:
        return jsonify(error='নাম প্রয়োজন'), 400
    if not isinstance(answers, list) or len(answers) != TOTAL:
        return jsonify(error='উত্তর সঠিকভাবে পাঠানো হয়নি'), 400

    try:
        seconds = max(0, min(int(data.get('seconds', 0)), TIME_LIMIT))
    except (TypeError, ValueError):
        seconds = None

    correct = wrong = 0
    for a, q in zip(answers, QUESTIONS):
        if a is None:
            continue
        if a == q['ans']:
            correct += 1
        else:
            wrong += 1
    skipped = TOTAL - correct - wrong
    grade = grade_for(correct * 100 / TOTAL)

    with db() as con:
        con.execute(
            'INSERT INTO scores (quiz,name,score,total,correct,wrong,skipped,grade,seconds,created_at) '
            'VALUES (?,?,?,?,?,?,?,?,?,?)',
            (ACTIVE_QUIZ, name, correct, TOTAL, correct, wrong, skipped, grade, seconds,
             datetime.now().strftime('%Y-%m-%d %H:%M:%S')))
        rank = con.execute(
            'SELECT COUNT(*) FROM scores WHERE quiz=? AND (score>? OR (score=? AND seconds<?))',
            (ACTIVE_QUIZ, correct, correct, seconds if seconds is not None else TIME_LIMIT)
        ).fetchone()[0] + 1

    return jsonify(score=correct, total=TOTAL, correct=correct, wrong=wrong,
                   skipped=skipped, grade=grade, rank=rank,
                   key=[q['ans'] for q in QUESTIONS])


def top_scores(limit=100):
    with db() as con:
        return con.execute(
            'SELECT * FROM scores WHERE quiz=? '
            'ORDER BY score DESC, seconds IS NULL, seconds ASC, created_at ASC LIMIT ?',
            (ACTIVE_QUIZ, limit)).fetchall()


@app.route('/leaderboard')
def leaderboard():
    return render_template('leaderboard.html', title=QUIZ['title'], scores=top_scores())


@app.route('/api/leaderboard')
def api_leaderboard():
    return jsonify([dict(r) for r in top_scores()])


@app.route('/robots.txt')
def robots():
    return send_from_directory(STATIC, 'robots.txt', mimetype='text/plain')


if __name__ == '__main__':
    app.run(debug=False, host='0.0.0.0', port=8000)
