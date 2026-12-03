// Questions & time limit come from the server (questions.json → app.py).
// Correct answers are NOT sent to the browser; the server scores on submit.
const DATA = JSON.parse(document.getElementById("quiz-data").textContent);
const QUESTIONS = DATA.questions;
const TOTAL = QUESTIONS.length;
const TIME_LIMIT = DATA.timeLimit; // seconds
const STORE = "mcq:" + DATA.title;
const LABELS = ["ক", "খ", "গ", "ঘ"];

let state = null; // { name, answers[], current, startedAt, endsAt }
let tick = null;
let advanceTimer = null;
let submitting = false;

// ── helpers ──────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const $$ = (sel) => document.querySelectorAll(sel);
const bn = (n) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]);
const mmss = (s) => bn(Math.floor(s / 60)) + ":" + bn(String(s % 60).padStart(2, "0"));
const answeredCount = () => state.answers.filter((a) => a !== null).length;
const setText = (sel, txt) => $$(sel).forEach((el) => (el.textContent = txt));

function show(id) {
  $$(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
  document.body.dataset.screen = id;
  closeSheet();
  window.scrollTo(0, 0);
}
const save = () => localStorage.setItem(STORE, JSON.stringify(state));
const clearSaved = () => localStorage.removeItem(STORE);

function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && Array.isArray(s.answers) && s.answers.length === TOTAL) return s;
  } catch {}
  return null;
}

// ── intro ────────────────────────────────────────────────
$("facts").innerHTML = [
  [bn(TOTAL), "প্রশ্ন"],
  [bn(Math.round(TIME_LIMIT / 60)), "মিনিট"],
  ["A+", "সর্বোচ্চ গ্রেড"],
].map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join("");

$("name").value = localStorage.getItem("mcq:name") || "";

const saved = loadSaved();
if (saved) {
  $("resumeBtn").hidden = false;
  $("resumeBtn").textContent =
    `আগের কুইজ চালিয়ে যাও · ${bn(saved.answers.filter((a) => a !== null).length)}/${bn(TOTAL)}`;
}

$("startForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("name").value.trim();
  $("name").classList.toggle("invalid", !name);
  $("nameError").hidden = !!name;
  if (!name) return $("name").focus();
  localStorage.setItem("mcq:name", name);
  const now = Date.now();
  state = { name, answers: Array(TOTAL).fill(null), current: 0, startedAt: now, endsAt: now + TIME_LIMIT * 1000 };
  save();
  begin();
});
$("name").addEventListener("input", () => {
  $("name").classList.remove("invalid");
  $("nameError").hidden = true;
});

$("resumeBtn").addEventListener("click", () => {
  state = saved;
  begin();
});

function begin() {
  submitting = false;
  buildPalette();
  show("quiz");
  render();
  runTimer();
}

// ── timer ────────────────────────────────────────────────
function runTimer() {
  clearInterval(tick);
  const update = () => {
    const left = Math.max(0, Math.round((state.endsAt - Date.now()) / 1000));
    setText(".js-timer", mmss(left));
    $$(".js-timer-wrap").forEach((el) => el.classList.toggle("low", left <= 60));
    if (left === 0) submit(true);
  };
  tick = setInterval(update, 500);
  update();
}

// ── rendering ────────────────────────────────────────────
function buildPalette() {
  $("palette").innerHTML = "";
  QUESTIONS.forEach((_, i) => {
    const b = document.createElement("button");
    b.textContent = bn(i + 1);
    b.setAttribute("aria-label", "প্রশ্ন " + bn(i + 1));
    b.onclick = () => { go(i); closeSheet(); };
    $("palette").appendChild(b);
  });
}

function render() {
  const i = state.current;
  const q = QUESTIONS[i];
  const done = answeredCount();
  const pct = Math.round((done / TOTAL) * 100);

  $("qNum").textContent = `প্রশ্ন ${bn(i + 1)} / ${bn(TOTAL)}`;
  $("qText").textContent = q.q;
  setText(".js-count", `${bn(done)}/${bn(TOTAL)} উত্তর দেওয়া`);
  setText(".js-count-short", `${bn(i + 1)} / ${bn(TOTAL)}`);
  $("ring").setAttribute("stroke-dasharray", `${pct} 100`);
  $("ringText").textContent = bn(pct) + "%";
  $("qProg").style.width = pct + "%";

  const opts = $("options");
  const locked = state.answers[i] !== null;
  opts.innerHTML = "";
  opts.classList.toggle("locked", locked);
  $("lockNote").classList.toggle("off", !locked); // space stays reserved: no layout jump
  q.opts.forEach((text, j) => {
    const sel = state.answers[i] === j;
    const b = document.createElement("button");
    b.className = "opt" + (sel ? " sel" : "");
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", sel);
    b.innerHTML = `<span class="key">${LABELS[j]}</span><span class="txt"></span><kbd>${j + 1}</kbd>`;
    b.querySelector(".txt").textContent = text;
    b.disabled = locked && !sel;
    if (locked) b.setAttribute("aria-disabled", "true");
    b.onclick = () => choose(j);
    opts.appendChild(b);
  });

  const first = i === 0, last = i === TOTAL - 1;
  $("prevBtn").disabled = $("mPrev").disabled = first;
  $("nextBtn").disabled = last;
  // Phone bottom bar: on the last question "next" becomes "submit"
  $("mNext").hidden = last;
  $("mSubmit").hidden = !last;

  [...$("palette").children].forEach((b, k) => {
    b.className = (state.answers[k] !== null ? "done" : "") + (k === i ? " cur" : "");
  });
}

// ── question change transition ───────────────────────────
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)").matches;
const SHIFT = 14; // px the question slides: subtle, just enough to show direction
let animToken = 0;
let busy = false; // true while the old question is leaving: ignore answer taps

function go(i) {
  clearTimeout(advanceTimer);
  if (i < 0 || i >= TOTAL || i === state.current) return;
  const dir = i > state.current ? 1 : -1;
  state.current = i;
  save();
  if (REDUCED_MOTION) return showQuestion();
  slide(dir);
}

function showQuestion() {
  render();
  // Phones scroll the question area (app-shell), others scroll the page. Only if needed.
  if (window.innerWidth < 640) document.querySelector(".quiz").scrollTop = 0;
  else if (window.innerWidth < 1024 && window.scrollY > 0) window.scrollTo({ top: 0, behavior: "smooth" });
}

async function slide(dir) {
  const token = ++animToken;
  // only the content slides; the card frame and its আগের/পরের buttons stay put
  const els = [$("qNum"), $("qBody")];
  busy = true;
  // leave: fade + slide toward the direction of travel
  els.forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
  await Promise.all(els.map((el, n) =>
    el.animate(
      [{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateX(${-dir * SHIFT}px)` }],
      { duration: 130, delay: n * 15, easing: "cubic-bezier(.4, 0, 1, 1)", fill: "forwards" },
    ).finished.catch(() => {})));
  if (token !== animToken) return; // a newer navigation took over
  showQuestion();
  busy = false;
  // enter: come in from the other side, with the options following slightly behind
  els.forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
  els.forEach((el, n) => el.animate(
    [{ opacity: 0, transform: `translateX(${dir * SHIFT}px)` }, { opacity: 1, transform: "none" }],
    { duration: 240, delay: n * 20, easing: "cubic-bezier(.2, .8, .2, 1)", fill: "backwards" },
  ));
  [...$("options").children].forEach((opt, n) => opt.animate(
    [{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }],
    { duration: 220, delay: 60 + n * 30, easing: "cubic-bezier(.2, .8, .2, 1)", fill: "backwards" },
  ));
}

function choose(j) {
  const i = state.current;
  if (busy || state.answers[i] !== null) return; // answers are final once chosen
  state.answers[i] = j;
  save();
  render();
  $("options").children[j].classList.add("just"); // press "pop" on the picked option
  // Move on to the next unanswered question after the pick has registered
  const next = state.answers.findIndex((a, k) => k > i && a === null);
  if (next !== -1) advanceTimer = setTimeout(() => go(next), 450);
}

$("prevBtn").onclick = $("mPrev").onclick = () => go(state.current - 1);
$("nextBtn").onclick = $("mNext").onclick = () => go(state.current + 1);
$$(".js-submit").forEach((b) => (b.onclick = () => submit(false)));

// ── phone: bottom sheet ──────────────────────────────────
const side = $("side");
function closeSheet() { document.body.classList.remove("sheet-open"); side.style.transform = ""; }
$("sheetBtn").onclick = () => document.body.classList.toggle("sheet-open");
$("backdrop").onclick = closeSheet;

// Drag the sheet down to close it. touchmove must be non-passive so we can
// preventDefault — otherwise the browser treats the drag as pull-to-refresh.
let dragY = null, dragDy = 0;
side.addEventListener("touchstart", (e) => {
  if (!document.body.classList.contains("sheet-open")) return;
  const onHandle = e.target.closest(".sheet-handle");
  if (!onHandle && side.scrollTop > 0) return; // let the sheet scroll its content
  dragY = e.touches[0].clientY; dragDy = 0;
  side.style.transition = "none";
}, { passive: true });
side.addEventListener("touchmove", (e) => {
  if (dragY === null) return;
  dragDy = e.touches[0].clientY - dragY;
  if (dragDy > 0) {
    e.preventDefault();
    side.style.transform = `translateY(${dragDy}px)`;
  } else if (side.scrollHeight <= side.clientHeight) {
    e.preventDefault(); // nothing to scroll: don't let the page move behind
  }
}, { passive: false });
side.addEventListener("touchend", () => {
  if (dragY === null) return;
  side.style.transition = "";
  if (dragDy > 80) closeSheet(); else side.style.transform = "";
  dragY = null;
});
$("backdrop").addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });

// ── keyboard (desktop) ───────────────────────────────────
document.addEventListener("keydown", (e) => {
  if (modalOpen()) return; // the dialog handles its own keys
  if (e.key === "Escape") return closeSheet();
  if (document.body.dataset.screen !== "quiz" || e.target.tagName === "INPUT") return;
  if (e.key === "ArrowRight") go(state.current + 1);
  else if (e.key === "ArrowLeft") go(state.current - 1);
  else if (/^[1-4]$/.test(e.key) && e.key <= QUESTIONS[state.current].opts.length) choose(e.key - 1);
});

// ── swipe (touch) ────────────────────────────────────────
// Anywhere on the quiz screen (incl. blank space), except the sheet / bottom bar.
let sx = null, sy = 0;
$("quiz").addEventListener("touchstart", (e) => {
  const blocked = e.target.closest(".q-side, .bottombar, .backdrop") ||
    document.body.classList.contains("sheet-open") || modalOpen() || e.touches.length > 1;
  sx = blocked ? null : e.touches[0].clientX;
  sy = e.touches[0].clientY;
}, { passive: true });
$("quiz").addEventListener("touchend", (e) => {
  if (sx === null) return;
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
  sx = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(state.current + (dx < 0 ? 1 : -1));
}, { passive: true });

// ── dialog (replaces browser confirm) ────────────────────
let modalResolve = null;
const modalOpen = () => !$("modal").hidden;

function openModal({ tone, title, body, stats, actions }) {
  const m = $("modal");
  m.dataset.tone = tone;
  $("mTitle").textContent = title;
  $("mBody").textContent = body;
  $("mStats").innerHTML = stats.map(([v, l, c]) => `<div class="${c}"><b>${v}</b><span>${l}</span></div>`).join("");
  $("mActions").innerHTML = "";
  actions.forEach(([value, label, cls]) => {
    const b = document.createElement("button");
    b.className = "btn lg " + cls;
    b.textContent = label;
    b.onclick = () => closeModal(value);
    $("mActions").appendChild(b);
  });
  m.hidden = false;
  m.classList.remove("closing");
  document.body.classList.add("modal-open");
  $("mActions").querySelector(".primary")?.focus({ preventScroll: true });
  return new Promise((resolve) => (modalResolve = resolve));
}

function closeModal(value) {
  if (!modalOpen()) return;
  const m = $("modal");
  m.classList.add("closing");
  setTimeout(() => { m.hidden = true; m.classList.remove("closing"); }, 180);
  document.body.classList.remove("modal-open");
  const r = modalResolve; modalResolve = null;
  r && r(value);
}

$("modalBackdrop").onclick = () => closeModal(null);
$("modal").addEventListener("touchmove", (e) => { if (!e.target.closest(".modal-box")) e.preventDefault(); }, { passive: false });
document.addEventListener("keydown", (e) => {
  if (!modalOpen()) return;
  if (e.key === "Escape") closeModal(null);
  if (e.key === "Tab") { // keep focus inside the dialog
    const f = [...$("mActions").children];
    const i = f.indexOf(document.activeElement);
    e.preventDefault();
    f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
  }
});

async function confirmSubmit() {
  const done = answeredCount(), left = TOTAL - done;
  const choice = await openModal(left ? {
    tone: "warn",
    title: `${bn(left)}টি প্রশ্ন বাকি আছে`,
    body: "এখন সাবমিট করলে বাকি প্রশ্নগুলো শূন্য ধরা হবে। সাবমিটের পর আর ফেরা যাবে না।",
    stats: [[bn(done), "উত্তর দেওয়া", "s-done"], [bn(left), "বাকি", "s-left"]],
    actions: [["goto", "বাকি প্রশ্নে যাও", ""], ["submit", "তবুও সাবমিট", "primary"]],
  } : {
    tone: "ok",
    title: "সব প্রশ্নের উত্তর দেওয়া হয়েছে",
    body: "সাবমিট করলে ফলাফল দেখতে পাবে। সাবমিটের পর আর ফেরা যাবে না।",
    stats: [[bn(done), "উত্তর দেওয়া", "s-done"], [$$(".js-timer")[0].textContent, "সময় বাকি", ""]],
    actions: [[null, "ফিরে যাও", ""], ["submit", "সাবমিট করো", "primary"]],
  });
  if (choice === "goto") {
    closeSheet();
    go(state.answers.findIndex((a) => a === null));
  }
  return choice === "submit";
}

// ── submit ───────────────────────────────────────────────
async function submit(timeUp) {
  if (submitting) return;
  if (timeUp) closeModal(null); // time ran out while the dialog was open
  else if (modalOpen() || !(await confirmSubmit()) || submitting) return;
  submitting = true;
  clearInterval(tick);
  clearTimeout(advanceTimer);
  $("sendMsg").textContent = timeUp ? "সময় শেষ! ফলাফল তৈরি হচ্ছে…" : "ফলাফল তৈরি হচ্ছে…";
  $("retryBtn").hidden = true;
  $("spinner").hidden = false;
  show("sending");
  send();
}

async function send() {
  const seconds = Math.min(TIME_LIMIT, Math.round((Date.now() - state.startedAt) / 1000));
  try {
    const r = await fetch("/api/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: state.name, answers: state.answers, seconds }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "error");
    clearSaved();
    showResult(d, seconds);
  } catch (err) {
    $("spinner").hidden = true;
    $("sendMsg").textContent = "সার্ভারে পাঠানো যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করো।";
    $("retryBtn").hidden = false;
  }
}
$("retryBtn").onclick = () => {
  $("retryBtn").hidden = true;
  $("spinner").hidden = false;
  $("sendMsg").textContent = "আবার চেষ্টা হচ্ছে…";
  send();
};

// ── result ───────────────────────────────────────────────
const MESSAGES = { "A+": "অসাধারণ! দুর্দান্ত প্রস্তুতি।", A: "চমৎকার! খুব ভালো করেছ।", "B+": "ভালো! আরেকটু হলেই A।", B: "মোটামুটি ভালো, আরও অনুশীলন করো।", C: "আরও পড়াশোনা দরকার।", D: "হাল ছেড়ো না, আবার চেষ্টা করো।" };

function showResult(d, seconds) {
  $("rName").textContent = state.name;
  $("rMsg").textContent = MESSAGES[d.grade] || "";
  $("rScore").textContent = bn(d.score);
  $("rTotal").textContent = "/ " + bn(d.total);
  $("rGrade").textContent = "গ্রেড " + d.grade;
  $("rRank").textContent = "র‍্যাংক #" + bn(d.rank);
  $("rCorrect").textContent = bn(d.correct);
  $("rWrong").textContent = bn(d.wrong);
  $("rSkip").textContent = bn(d.skipped);
  $("rTime").textContent = mmss(seconds);
  $("rRing").setAttribute("stroke-dasharray", "0 100");
  const pct = Math.round((d.score / d.total) * 100);
  requestAnimationFrame(() => setTimeout(() => $("rRing").setAttribute("stroke-dasharray", `${pct} 100`), 50));

  const list = $("review");
  list.innerHTML = "";
  QUESTIONS.forEach((q, i) => {
    const ua = state.answers[i], key = d.key[i], ok = ua === key;
    const status = ua === null ? "skip" : ok ? "right" : "wrong";
    const div = document.createElement("div");
    div.className = "card rv " + status;
    div.innerHTML =
      `<div class="rv-top"><span class="rv-n">${bn(i + 1)}</span><p class="rv-q"></p></div><div class="rv-ans"></div>`;
    div.querySelector(".rv-q").textContent = q.q;
    const ans = div.querySelector(".rv-ans");
    const add = (cls, txt) => { const p = document.createElement("p"); p.className = cls; p.textContent = txt; ans.appendChild(p); };
    if (status === "wrong") add("a-bad", `${LABELS[ua]}. ${q.opts[ua]}`);
    if (status === "skip") add("a-skip", "উত্তর দেওয়া হয়নি");
    add("a-ok", `✓ ${LABELS[key]}. ${q.opts[key]}`);
    list.appendChild(div);
  });

  const counts = { all: TOTAL, wrong: d.wrong, skip: d.skipped };
  const names = { all: "সব", wrong: "ভুল", skip: "বাদ" };
  $$("#seg button").forEach((b) => (b.textContent = `${names[b.dataset.f]} ${bn(counts[b.dataset.f])}`));
  setFilter("all");
  show("result");
}

function setFilter(f) {
  $("review").dataset.filter = f;
  $$("#seg button").forEach((b) => b.classList.toggle("on", b.dataset.f === f));
  const visible = f === "all" ? TOTAL : $$(`#review .rv.${f}`).length;
  $("reviewEmpty").hidden = visible > 0;
}
$$("#seg button").forEach((b) => (b.onclick = () => setFilter(b.dataset.f)));

$("againBtn").onclick = () => {
  $("resumeBtn").hidden = true;
  show("intro");
};
