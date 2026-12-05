// Desk Cat — renderer: draws the keyboard and animates the cat from input events.
const NS = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);

// ---------- keyboard layout (60%), widths in key units ----------
const U = 13.4;
const GAP = 1.6;
const LAYOUT = [
  [['Backquote', 1, 'accent'], '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'Minus', 'Equal', ['Backspace', 2]],
  [['Tab', 1.5], 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', 'BracketLeft', 'BracketRight', ['Backslash', 1.5]],
  [['CapsLock', 1.75], 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Semicolon', 'Quote', ['Enter', 2.25, 'accent']],
  [['Shift', 2.25], 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'Comma', 'Period', 'Slash', ['ShiftRight', 2.75]],
  [['Ctrl', 1.25], ['Meta', 1.25], ['Alt', 1.25], ['Space', 6.25], ['AltRight', 1.25], ['MetaRight', 1.25], ['Fn', 1.25, 'accent'], ['CtrlRight', 1.25]],
];

const keyEls = {}; // name -> <g>
function buildKeyboard() {
  const kb = $('kb');
  LAYOUT.forEach((row, r) => {
    let x = 0;
    for (const item of row) {
      const [name, w = 1, cls = ''] = Array.isArray(item) ? item : [item];
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', `key ${cls}`);
      const kw = w * U - GAP, kh = U - GAP;
      const base = document.createElementNS(NS, 'rect');
      Object.entries({ x, y: r * U + 1.4, width: kw, height: kh, rx: 2, fill: cls ? '#3e8f78' : '#b9b3a5' })
        .forEach(([k, v]) => base.setAttribute(k, v));
      const top = document.createElementNS(NS, 'rect');
      Object.entries({ class: 'top', x, y: r * U, width: kw, height: kh, rx: 2, fill: cls ? '#7fd1b9' : '#f4f1ea' })
        .forEach(([k, v]) => top.setAttribute(k, v));
      g.append(base, top);
      kb.append(g);
      keyEls[name] = g;
      x += w * U;
    }
  });
  const base = $('kbBase');
  base.setAttribute('width', 15 * U + 8 - GAP);
  base.setAttribute('height', 5 * U + 8);
}

// Keys a 60% board doesn't have get folded onto one that it does.
const ALIAS = {
  Escape: 'Backquote', F1: '1', F2: '2', F3: '3', F4: '4', F5: '5', F6: '6', F7: '7', F8: '8', F9: '9', F10: '0', F11: 'Minus', F12: 'Equal',
  Delete: 'Backspace', Insert: 'Backspace', Home: 'Backslash', End: 'Backslash', PageUp: 'Backslash', PageDown: 'Backslash',
  ArrowUp: 'ShiftRight', ArrowLeft: 'MetaRight', ArrowDown: 'Fn', ArrowRight: 'CtrlRight',
  NumpadEnter: 'Enter', NumpadAdd: 'Equal', NumpadSubtract: 'Minus', NumpadMultiply: '8', NumpadDivide: 'Slash', NumpadDecimal: 'Period',
  PrintScreen: 'Backspace', ScrollLock: 'Backspace', NumLock: 'Backspace',
};
function keyFor(name) {
  if (keyEls[name]) return keyEls[name];
  if (ALIAS[name]) return keyEls[ALIAS[name]];
  const m = /^Numpad(\d)$/.exec(name);
  if (m) return keyEls[m[1]];
  return keyEls.Space;
}

const LABEL = {
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', Space: '␣', Enter: '⏎', Backspace: '⌫', Tab: '⇥', CapsLock: '⇪',
  Shift: '⇧', ShiftRight: '⇧', Ctrl: 'Ctrl', CtrlRight: 'Ctrl', Alt: 'Alt', AltRight: 'Alt', Meta: '⊞', MetaRight: '⊞',
  Escape: 'Esc', Delete: 'Del', Insert: 'Ins', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', PrintScreen: 'PrtSc',
};
function labelFor(name) {
  if (LABEL[name]) return LABEL[name];
  const m = /^Numpad(.+)$/.exec(name);
  if (m) return /^\d$/.test(m[1]) ? m[1] : ({ Enter: '⏎', Add: '+', Subtract: '-', Multiply: '*', Divide: '/', Decimal: '.' }[m[1]] || m[1]);
  return name;
}

// centre of a key in scene coordinates (the keyboard group is skewed)
const scene = $('scene');
function keyCenter(g) {
  const r = g.querySelector('.top');
  const m = scene.getScreenCTM().inverse().multiply(r.getScreenCTM());
  const p = new DOMPoint(+r.getAttribute('x') + +r.getAttribute('width') / 2, +r.getAttribute('y') + +r.getAttribute('height') / 2)
    .matrixTransform(m);
  return { x: p.x, y: p.y };
}

// ---------- state ----------
// a point inside an element, in scene coordinates (follows tilt + petting stretch)
function toScene(el, x, y) {
  const m = scene.getScreenCTM().inverse().multiply(el.getScreenCTM());
  const p = new DOMPoint(x, y).matrixTransform(m);
  return { x: p.x, y: p.y };
}
const shoulderEl = { L: $('shL'), R: $('shR') };
const shoulder = (side) => toScene(shoulderEl[side], +shoulderEl[side].getAttribute('cx'), +shoulderEl[side].getAttribute('cy'));
// mouse position in the keyboard's (skewed, tilted) desk plane, so it moves in perspective
const MOUSE_HOME = { x: -38, y: 34 };
let mouseLocal = { ...MOUSE_HOME };
let mousePos = { x: 0, y: 0 }; // same point in scene coordinates
let mouseDown = false;
let restL, restR, kbMidX;
let lastMouseAct = -1e9;

const paw = {
  L: { x: 0, y: 0, tx: 0, ty: 0, press: false, onKb: true, last: 0, lift: 0 },
  R: { x: 0, y: 0, tx: 0, ty: 0, press: false, onKb: true, last: 0, lift: 0 },
};
const downKeys = new Map(); // key name -> { el, side }
const recent = [];
let nextSide = 'R';
const catEl = $('cat');
const stretch = { x: 0, v: 0 };
const gaze = { cursor: { x: 150, y: 200 }, key: null, until: 0, cur: {} };
const pupils = ['eyeL', 'eyeR'].map((id) => ({ eye: $(id).querySelector('.iris'), el: $(id).querySelector('.pupil') }));

function updateGaze(now) {
  const t = now < gaze.until && gaze.key ? gaze.key : gaze.cursor;
  for (const p of pupils) {
    const e = toScene(p.eye, +p.eye.getAttribute('cx'), +p.eye.getAttribute('cy'));
    const dx = t.x - e.x, dy = t.y - e.y;
    const len = Math.hypot(dx, dy) || 1;
    const k = Math.min(4.2, len / 22) / len;
    const c = p.cur || (p.cur = { x: 0, y: 0 });
    c.x += (dx * k - c.x) * 0.35;
    c.y += (dy * k * 0.85 - c.y) * 0.35;
    p.el.setAttribute('transform', `translate(${c.x.toFixed(2)} ${c.y.toFixed(2)})`);
  }
}

// ---------- input handlers ----------
function onKey({ name, down }) {
  const now = performance.now();
  if (down) {
    const el = keyFor(name);
    const c = keyCenter(el);
    let side;
    if (name === 'Space' || name.startsWith('Ctrl') || name.startsWith('Alt')) { side = nextSide; nextSide = side === 'L' ? 'R' : 'L'; }
    else side = c.x < kbMidX ? 'L' : 'R';
    const p = paw[side];
    p.tx = c.x; p.ty = c.y; p.press = true; p.onKb = true; p.last = now;
    el.classList.add('down');
    downKeys.set(name, { el, side });
    recent.push(now);
    gaze.key = c; gaze.until = now + 700; // look at the key being hit
    addCap(name, c);
  } else {
    const k = downKeys.get(name);
    if (k) {
      k.el.classList.remove('down');
      paw[k.side].press = false;
      paw[k.side].last = now;
      downKeys.delete(name);
    }
  }
}

let lastN = null;
function onCursor({ rx, ry, nx, ny }) {
  gaze.cursor = { x: rx, y: ry }; // eyes follow the pointer (unless watching a key)
  // the little mouse mirrors where the real one is on its screen
  mouseLocal = { x: MOUSE_HOME.x + (nx - 0.5) * 14, y: MOUSE_HOME.y + (ny - 0.5) * 22 };
  // the real mouse is moving -> left paw goes to the mouse (for a little while)
  if (lastN && (Math.abs(nx - lastN.nx) + Math.abs(ny - lastN.ny)) > 0.002) lastMouseAct = performance.now();
  lastN = { nx, ny };
}

function onClick(down) {
  mouseDown = down;
  lastMouseAct = performance.now();
}

// ---------- keycaps that pop up out of the key that was hit ----------
// Each one rises from its own key and fades on its own, so they never line up into readable words.
const capsEl = $('caps');
function addCap(name, at) {
  if (document.body.classList.contains('no-caps')) return;
  const label = labelFor(name);
  const d = document.createElement('div');
  d.className = 'cap' + (label.length > 1 || name === 'Space' ? ' wide' : '');
  d.textContent = label;
  d.style.left = `${(at.x + (Math.random() * 8 - 4)).toFixed(1)}px`;
  d.style.top = `${at.y.toFixed(1)}px`;
  d.style.setProperty('--drift', `${(Math.random() * 14 - 7).toFixed(1)}px`);
  capsEl.append(d);
  setTimeout(() => d.remove(), 950);
}

// ---------- animation loop ----------
const els = {
  armL: $('armL'), pawL: $('pawL'), shadowL: $('shadowL'),
  armR: $('armR'), pawR: $('pawR'), shadowR: $('shadowR'),
  armLEdge: $('armLEdge'), armREdge: $('armREdge'),
  mouse: $('mouse'),
};
const mousePlane = $('mousePlane');

function armPath(s, x, y) {
  // slight elbow bend so the arm doesn't look like a stick
  const mx = (s.x + x) / 2, my = (s.y + y) / 2 - 10;
  return `M${s.x},${s.y} Q${mx},${my} ${x},${y}`;
}

function frame(now) {
  // left paw: on the mouse only while the mouse is in use, otherwise resting on the keyboard
  const mouseBusy = mouseDown || now - lastMouseAct < 700;
  if (!paw.L.press) {
    if (mouseBusy && now - paw.L.last > 250) paw.L.onKb = false;
    else if (!mouseBusy) paw.L.onKb = true;
  }
  mousePos = toScene(mousePlane, mouseLocal.x, mouseLocal.y);
  if (!paw.L.onKb) { paw.L.tx = mousePos.x; paw.L.ty = mousePos.y - 4; }
  else if (!paw.L.press && now - paw.L.last > 900) { paw.L.tx = restL.x; paw.L.ty = restL.y; }
  // right paw rests above the home row when idle
  if (!paw.R.press && now - paw.R.last > 900) { paw.R.tx = restR.x; paw.R.ty = restR.y; }

  for (const side of ['L', 'R']) {
    const p = paw[side];
    p.x += (p.tx - p.x) * 0.45;
    p.y += (p.ty - p.y) * 0.45;
    const pressed = p.onKb ? p.press : mouseDown;
    const targetLift = pressed ? 0 : (p.onKb ? 7 : 2);
    p.lift += (targetLift - p.lift) * 0.5;
    const py = p.y - p.lift;
    const d = armPath(shoulder(side), p.x, py);
    els['arm' + side].setAttribute('d', d);
    els['arm' + side + 'Edge'].setAttribute('d', d);
    els['paw' + side].setAttribute('cx', p.x.toFixed(2));
    els['paw' + side].setAttribute('cy', py.toFixed(2));
    const sh = els['shadow' + side];
    sh.setAttribute('cx', p.x.toFixed(2));
    sh.setAttribute('cy', (p.y + 3).toFixed(2));
    sh.setAttribute('opacity', p.onKb ? (0.08 + p.lift * 0.015).toFixed(3) : 0);
  }

  updateGaze(now);

  // petting stretch: springy ease toward 1 while petted, back to 0 after
  const want = document.body.classList.contains('petted') ? 1 : 0;
  stretch.v += ((want - stretch.x) * 0.25 - stretch.v) * 0.5;
  stretch.x += stretch.v;
  const sx = 1 - 0.03 * stretch.x, sy = 1 + 0.06 * stretch.x;
  catEl.setAttribute('transform',
    `translate(0 ${(-3 * stretch.x).toFixed(2)}) translate(150 184) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(-150 -184)`);
  // round mouse, gently leaned along the desk's depth direction and slightly flattened
  els.mouse.setAttribute('transform', `translate(${mousePos.x.toFixed(2)} ${mousePos.y.toFixed(2)}) rotate(28) scale(${mouseDown ? 0.95 : 1} ${(mouseDown ? 0.95 : 1) * 0.82})`);

  while (recent.length && now - recent[0] > 1500) recent.shift();
  document.body.classList.toggle('busy', recent.length >= 6);

  requestAnimationFrame(frame);
}

// ---------- blink ----------
function scheduleBlink() {
  setTimeout(() => {
    document.body.classList.add('blink');
    setTimeout(() => { document.body.classList.remove('blink'); scheduleBlink(); }, 130);
  }, 2200 + Math.random() * 4000);
}

// ---------- hover / drag (window is click-through except over the cat) ----------
let ignoring = true;
function setIgnore(v) {
  if (v === ignoring) return;
  ignoring = v;
  window.deskCat.setIgnore(v);
}
document.addEventListener('mousemove', (e) => setIgnore(!e.target.closest?.('.hit')));
document.addEventListener('mouseleave', () => setIgnore(true));
let press = null;
document.addEventListener('mousedown', (e) => {
  if (e.button === 0 && e.target.closest?.('.hit')) {
    press = { x: e.screenX, y: e.screenY, t: performance.now() };
    document.body.classList.add('dragging');
    window.deskCat.dragStart();
  }
});
document.addEventListener('mouseup', (e) => {
  document.body.classList.remove('dragging');
  if (press && Math.hypot(e.screenX - press.x, e.screenY - press.y) < 4 && performance.now() - press.t < 500) pet();
  press = null;
});

// petted: eyes close contentedly and the cat stretches up into your hand
let petTimer = 0;
function pet() {
  document.body.classList.add('petted');
  clearTimeout(petTimer);
  petTimer = setTimeout(() => document.body.classList.remove('petted'), 1600);
}
window.__pet = pet; // used by snapshot mode

// ---------- boot ----------
buildKeyboard();
restR = keyCenter(keyEls.K);
restL = keyCenter(keyEls.D);
kbMidX = (keyCenter(keyEls.Backquote).x + keyCenter(keyEls.Backspace).x) / 2;
paw.R.x = paw.R.tx = restR.x; paw.R.y = paw.R.ty = restR.y;
paw.L.x = paw.L.tx = restL.x; paw.L.y = paw.L.ty = restL.y;

window.deskCat.onKey(onKey);
window.deskCat.onCursor(onCursor);
window.deskCat.onClick(onClick);
window.deskCat.onSettings((s) => {
  document.body.classList.toggle('no-caps', !s.showCaps);
  const COATS = ['black', 'white', 'orange', 'tabby', 'grey', 'tuxedo', 'calico', 'siamese'];
  document.body.dataset.cat = COATS.includes(s.cat) ? s.cat : 'black';
});
let toastTimer = 0;
window.deskCat.onToast((msg) => {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1300);
});
requestAnimationFrame(frame);
scheduleBlink();
