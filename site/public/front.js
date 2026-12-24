// den. front page: motion and interaction.
// Everything here acts on rows that are already in index.html, so if this file fails to load,
// the page still reads top to bottom with the board on its first state.

// Tells the CSS the script is running (pokes start hidden only when this class is there).
document.documentElement.classList.add('js');

// Visitors who turn on "reduce motion" in their system settings get a still page:
// no live board, no parallax, no buzz, no smooth scrolling. Chips and the list still work.
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// The six statuses: CSS colour class, tag label (statusChipLabels in the app) and a line in
// den.'s voice. Sleeping / guests / hang are getVibe's exact words; the other three are new.
const ST = {
  home:  { cls: 's-home',  tag: 'Home',         line: (n) => `${n}'s home. Door's open.` },
  sleep: { cls: 's-sleep', tag: 'Sleeping',     line: (n) => `${n}'s asleep. Tiptoe mode.` },
  study: { cls: 's-study', tag: 'Studying',     line: (n) => `${n}'s studying. Headphones on.` },
  guest: { cls: 's-guest', tag: 'Guests over',  line: (n) => `${n} has people over. Say hi.` },
  out:   { cls: 's-out',   tag: 'Out',          line: (n) => `${n}'s out. Back later.` },
  hang:  { cls: 's-hang',  tag: 'Down to hang', line: (n) => `${n}'s down to hang. Go say hey.` },
};
const STATUS_CLASSES = Object.values(ST).map((s) => s.cls);

// Swap a status class on an element, keeping its other classes.
function setStatus(el, key) {
  el.classList.remove(...STATUS_CLASSES);
  el.classList.add(ST[key].cls);
}

// Restart a one-shot CSS animation (removing and re-adding the class replays it).
function replay(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

// ─── Live board: the suite lives its evening, one change every 2.6 s ─────────
const BOARD_STEP_MS = 2600;
const NAMES = ['Jordan', 'Sam', 'Priya', 'Alex'];
// [row, new status, small line under the name]
const SCRIPT = [
  [1, 'hang', 'just now'],
  [3, 'home', 'just got back'],
  [2, 'study', 'until midnight'],
  [1, 'home', 'since 8:40 pm'],
  [3, 'out', 'back around 1:00 am'],
  [2, 'guest', '2 friends over'],
];
const say = document.getElementById('say');
const stop = document.getElementById('stop');
let step = 0;
let boardTimer = null;

function boardStep() {
  const [i, key, sub] = SCRIPT[step++ % SCRIPT.length];
  const row = document.getElementById('m' + i);
  setStatus(row, key);
  row.querySelector('small').textContent = sub;
  const tag = row.querySelector('.tag');
  tag.textContent = ST[key].tag;
  replay(tag, 'bump');

  // The line under "who's home." fades out, changes, fades back in.
  say.style.opacity = '0';
  setTimeout(() => {
    say.textContent = ST[key].line(NAMES[i]);
    say.style.opacity = '1';
  }, 180);

  // The hero's full stop wears the latest colour. Grey "out" is skipped, like the logo:
  // a grey dot looks switched off.
  if (key !== 'out') setStatus(stop, key);

  scheduleBoard();
}

function scheduleBoard() {
  clearTimeout(boardTimer);
  boardTimer = setTimeout(boardStep, BOARD_STEP_MS);
}

if (!reduce) {
  scheduleBoard();
  // Pause while the tab is hidden, so coming back shows one change at a time, not a burst.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(boardTimer);
    else scheduleBoard();
  });
}

// ─── Six statuses: click a chip, the big sentence changes (click only) ───────
const sayBig = document.getElementById('sayBig');
const sentence = document.getElementById('sentence');
const chips = [...document.querySelectorAll('#chips .chip')];
const WHO = { home: 'Sam', sleep: 'Jordan', study: 'Maya', guest: 'Priya', out: 'Alex', hang: 'Sam' };
let current = 'sleep';

function pick(key) {
  if (key === current) return;
  current = key;
  for (const chip of chips) {
    const on = chip.dataset.k === key;
    chip.classList.toggle('on', on);
    chip.setAttribute('aria-pressed', String(on));
  }
  setStatus(sayBig, key);
  sentence.textContent = ST[key].line(WHO[key]);
  if (!reduce) replay(sentence, 'swap');
}
for (const chip of chips) chip.addEventListener('click', () => pick(chip.dataset.k));

// ─── Smooth scrolling (Lenis), mouse and trackpad only ───────────────────────
// Lenis leaves touch scrolling alone by default (syncTouch: false), so phones scroll normally.
let lenis = null;
if (!reduce && window.Lenis) {
  lenis = new window.Lenis({ lerp: 0.09 });
  window.lenis = lenis; // handy for checking in the browser console
  const raf = (t) => {
    lenis.raf(t);
    requestAnimationFrame(raf);
  };
  requestAnimationFrame(raf);
}

// ─── Nav links: land with the section title below the sticky bar ─────────────
// The CSS sets the gap (scroll-margin-top on sections = bar height). The browser honours it, and so
// does Lenis 1.3 (it reads scroll-margin-top itself), so no extra offset here or it lands twice as low.
for (const link of document.querySelectorAll('a[href^="#"]')) {
  link.addEventListener('click', (e) => {
    const target = document.querySelector(link.getAttribute('href'));
    if (!target || !lenis) return;
    e.preventDefault();
    lenis.scrollTo(target);
    history.pushState(null, '', link.getAttribute('href'));
  });
}

// ─── Parallax: the two floating cards drift at their own speeds ──────────────
const floats = [...document.querySelectorAll('.float')];
const FLOAT_SPEEDS = [-0.12, 0.08]; // px of drift per px scrolled; negative drifts up
const desktop = matchMedia('(min-width: 901px)'); // the cards are hidden below this

function parallax() {
  if (reduce || !desktop.matches) return;
  floats.forEach((f, i) => {
    f.style.transform = `translateY(${scrollY * FLOAT_SPEEDS[i % FLOAT_SPEEDS.length]}px)`;
  });
}

// ─── Pokes: buzz in as you scroll, swipe sideways to clear ───────────────────
const SWIPE_AWAY_PX = 110;
const bubbles = [...document.querySelectorAll('#pokes .bubble')];
const hint = document.getElementById('swipeHint');
const state = bubbles.map(() => 'waiting'); // waiting → in → gone (swiped away)

function updateHint() {
  hint.classList.toggle('on', state.includes('in'));
}

function updatePokes() {
  bubbles.forEach((b, i) => {
    // Each slot has its own line on the screen; later ones need a bit more scrolling.
    // With reduced motion they simply show whenever they're on screen.
    const line = reduce ? innerHeight : innerHeight * (0.82 - i * 0.12);
    const reached = b.parentElement.getBoundingClientRect().top < line;

    if (reached && state[i] === 'waiting') {
      state[i] = 'in';
      b.classList.remove('gone');
      b.style.transform = '';
      b.style.opacity = '';
      b.classList.add('in');
      if (!b.classList.contains('quiet') && !reduce) replay(b, 'buzz');
    }
    // Scrolled back up above it: reset, so scrolling down again brings it back.
    if (!reached && state[i] !== 'waiting') {
      state[i] = 'waiting';
      b.classList.remove('in', 'buzz', 'gone');
      b.style.transform = '';
      b.style.opacity = '';
    }
  });
  updateHint();
}

// Drag (mouse or finger) sideways. CSS "touch-action: pan-y" keeps vertical swipes as page scrolls.
bubbles.forEach((b, i) => {
  let x0 = null;
  let dx = 0;

  b.addEventListener('pointerdown', (e) => {
    if (state[i] !== 'in') return;
    x0 = e.clientX;
    dx = 0;
    try { b.setPointerCapture(e.pointerId); } catch { /* not supported: drag still works */ }
    b.classList.add('dragging');
    b.classList.remove('buzz');
  });

  b.addEventListener('pointermove', (e) => {
    if (x0 === null) return;
    dx = e.clientX - x0;
    b.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`;
    b.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / 320));
  });

  const end = () => {
    if (x0 === null) return;
    x0 = null;
    b.classList.remove('dragging');
    if (Math.abs(dx) > SWIPE_AWAY_PX) {
      state[i] = 'gone';
      const dir = Math.sign(dx);
      b.style.transform = `translateX(${dir * 480}px) rotate(${dir * 8}deg)`;
      b.style.opacity = '0';
      setTimeout(() => {
        if (state[i] === 'gone') {
          b.classList.add('gone');
          b.classList.remove('in');
        }
      }, 300);
    } else {
      // Not far enough: spring back.
      b.style.transform = '';
      b.style.opacity = '';
    }
    updateHint();
  };
  b.addEventListener('pointerup', end);
  b.addEventListener('pointercancel', end);
});

// ─── Scroll: one handler, at most once per frame ─────────────────────────────
let queued = false;
function onScroll() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    parallax();
    updatePokes();
  });
}
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', onScroll, { passive: true });
parallax();
updatePokes();

// ─── Download for Android ────────────────────────────────────────────────────
// The button is a plain link to the newest den.apk, so it works without this script.
// Tapping it also shows how to install, under the buttons.
for (const link of document.querySelectorAll('.pill.android')) {
  link.addEventListener('click', () => {
    document.getElementById(link.getAttribute('aria-describedby'))?.classList.add('show');
  });
}

// ─── Add to iPhone: the steps on an iPhone, a QR code everywhere else ────────
const STEP_MS = 2700; // how long each picture stays before the next
const LEAVE_MS = 220; // matches .sheet.leaving in index.html
const CLOSE_SWIPE_PX = 90; // a shorter swipe down slides back up
const onIphone = document.documentElement.dataset.place?.startsWith('iphone') ?? false;
const stepsSheet = document.getElementById('iphoneSteps');
const qrSheet = document.getElementById('iphoneQr');
const scenes = [...stepsSheet.querySelectorAll('.scene')];
const steps = [...stepsSheet.querySelectorAll('.step')];
let stepTimer = null;

function showStep(i) {
  scenes.forEach((scene, n) => scene.classList.toggle('on', n === i));
  steps.forEach((button, n) => {
    button.classList.toggle('on', n === i);
    if (n === i) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  });
  // With reduced motion the picture stays on the step you picked.
  clearTimeout(stepTimer);
  if (!reduce) stepTimer = setTimeout(() => showStep((i + 1) % steps.length), STEP_MS);
}
steps.forEach((button, i) => button.addEventListener('click', () => showStep(i)));

function openSheet(sheet) {
  if (sheet.open) return;
  // Hold the page still behind it. The padding stands in for the scrollbar, so nothing shifts.
  const root = document.documentElement;
  root.style.paddingRight = `${innerWidth - root.clientWidth}px`;
  root.classList.add('locked');
  lenis?.stop();
  sheet.showModal();
  if (sheet === stepsSheet) showStep(0);
}

function closeSheet(sheet) {
  if (!sheet.open || sheet.classList.contains('leaving')) return;
  sheet.classList.add('leaving');
  sheet.style.transform = '';
  sheet.style.transition = '';
  setTimeout(() => sheet.close(), reduce ? 0 : LEAVE_MS);
}

for (const sheet of [stepsSheet, qrSheet]) {
  sheet.querySelector('.done').addEventListener('click', () => closeSheet(sheet));
  // Escape: slide away like the other ways out, instead of vanishing.
  sheet.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeSheet(sheet);
  });
  // The dimmed area counts as the dialog itself, so check the tap landed outside its box.
  sheet.addEventListener('click', (e) => {
    const box = sheet.getBoundingClientRect();
    const inside = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
    if (e.target === sheet && !inside) closeSheet(sheet);
  });
  // Runs however it closed, so the page can never stay locked.
  sheet.addEventListener('close', () => {
    clearTimeout(stepTimer);
    sheet.classList.remove('leaving');
    document.documentElement.classList.remove('locked');
    document.documentElement.style.paddingRight = '';
    lenis?.start();
    // Forget #iphone, so a reload doesn't open the popup again.
    if (location.hash === '#iphone') history.replaceState(null, '', location.pathname + location.search);
  });
}

// Swipe down to close. Only from the top of the sheet, so it still scrolls on short screens.
let swipeFrom = null;
let swiped = 0;
stepsSheet.addEventListener('touchstart', (e) => {
  swipeFrom = e.touches.length === 1 && stepsSheet.scrollTop <= 0 ? e.touches[0].clientY : null;
  swiped = 0;
}, { passive: true });
stepsSheet.addEventListener('touchmove', (e) => {
  if (swipeFrom === null || stepsSheet.classList.contains('leaving')) return;
  const down = e.touches[0].clientY - swipeFrom;
  if (down <= 0 && swiped === 0) {
    swipeFrom = null; // going up first: that's a scroll
    return;
  }
  if (e.cancelable) e.preventDefault();
  swiped = Math.max(0, down);
  stepsSheet.style.transition = 'none';
  stepsSheet.style.transform = `translateY(${swiped}px)`;
}, { passive: false });
const endSwipe = (e) => {
  if (swipeFrom === null) return;
  swipeFrom = null;
  if (e.type === 'touchend' && swiped > CLOSE_SWIPE_PX) {
    closeSheet(stepsSheet);
  } else if (swiped > 0) {
    stepsSheet.style.transition = 'transform .2s cubic-bezier(.33, 1, .68, 1)';
    stepsSheet.style.transform = '';
  }
};
stepsSheet.addEventListener('touchend', endSwipe);
stepsSheet.addEventListener('touchcancel', endSwipe);

for (const btn of document.querySelectorAll('.pill.iphone')) {
  btn.addEventListener('click', () => openSheet(onIphone ? stepsSheet : qrSheet));
}
// The QR code's address: an iPhone goes straight to the steps.
if (onIphone && location.hash === '#iphone') openSheet(stepsSheet);

// ─── The shared list: tap to tick off ────────────────────────────────────────
for (const item of document.querySelectorAll('#listPanel .item')) {
  item.addEventListener('click', () => {
    const done = item.getAttribute('aria-pressed') === 'true';
    item.setAttribute('aria-pressed', String(!done));
  });
}
