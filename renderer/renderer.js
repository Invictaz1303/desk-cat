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
const SHOULDER = { L: { x: 128, y: 134 }, R: { x: 172, y: 134 } };
const MOUSE_HOME = { x: 44, y: 206 };
let mousePos = { ...MOUSE_HOME };
let mouseDown = false;
let restR, kbMidX;

const paw = {
  L: { x: 44, y: 196, tx: 44, ty: 196, press: false, onKb: false, last: 0, lift: 0 },
  R: { x: 0, y: 0, tx: 0, ty: 0, press: false, onKb: true, last: 0, lift: 0 },
};
const downKeys = new Map(); // key name -> { el, side }
const recent = [];
let nextSide = 'R';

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
    addCap(name);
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
  // eyes follow the pointer
  for (const [id, ex] of [['eyeL', 131], ['eyeR', 169]]) {
    const dx = rx - ex, dy = ry - 79;
    const len = Math.hypot(dx, dy) || 1;
    const k = Math.min(4, len / 25) / len;
    const pupil = $(id).querySelector('.pupil');
    pupil.setAttribute('transform', `translate(${(dx * k).toFixed(2)} ${(dy * k * 0.8).toFixed(2)})`);
  }
  // the little mouse mirrors where the real one is on its screen
  mousePos = { x: MOUSE_HOME.x + (nx - 0.5) * 20, y: MOUSE_HOME.y + (ny - 0.5) * 12 };
  // moving the real mouse calls the left paw back to the mouse
  if (lastN && (Math.abs(nx - lastN.nx) + Math.abs(ny - lastN.ny)) > 0.002 && performance.now() - paw.L.last > 250 && !paw.L.press) {
    paw.L.onKb = false;
  }
  lastN = { nx, ny };
}

function onClick(down) {
  mouseDown = down;
  if (down && !paw.L.press) paw.L.onKb = false;
}

// ---------- flying keycaps ----------
const capsEl = $('caps');
function addCap(name) {
  if (document.body.classList.contains('no-caps')) return;
  const label = labelFor(name);
  const d = document.createElement('div');
  d.className = 'cap' + (label.length > 1 || name === 'Space' ? ' wide' : '');
  d.textContent = label;
  capsEl.append(d);
  const live = [...capsEl.querySelectorAll('.cap:not(.out)')];
  if (live.length > 5) dismiss(live[0]);
  setTimeout(() => dismiss(d), 1400);
}
function dismiss(d) {
  if (d.classList.contains('out')) return;
  d.classList.add('out');
  setTimeout(() => d.remove(), 400);
}

// ---------- animation loop ----------
const els = {
  armL: $('armL'), pawL: $('pawL'), shadowL: $('shadowL'),
  armR: $('armR'), pawR: $('pawR'), shadowR: $('shadowR'),
  armLEdge: $('armLEdge'), armREdge: $('armREdge'),
  mouse: $('mouse'),
};

function armPath(s, x, y) {
  // slight elbow bend so the arm doesn't look like a stick
  const mx = (s.x + x) / 2, my = (s.y + y) / 2 - 10;
  return `M${s.x},${s.y} Q${mx},${my} ${x},${y}`;
}

function frame(now) {
  // left paw goes home to the mouse when idle
  if (paw.L.onKb && !paw.L.press && now - paw.L.last > 900) paw.L.onKb = false;
  if (!paw.L.onKb) { paw.L.tx = mousePos.x; paw.L.ty = mousePos.y - 8; }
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
    const d = armPath(SHOULDER[side], p.x, py);
    els['arm' + side].setAttribute('d', d);
    els['arm' + side + 'Edge'].setAttribute('d', d);
    els['paw' + side].setAttribute('cx', p.x.toFixed(2));
    els['paw' + side].setAttribute('cy', py.toFixed(2));
    const sh = els['shadow' + side];
    sh.setAttribute('cx', p.x.toFixed(2));
    sh.setAttribute('cy', (p.y + 3).toFixed(2));
    sh.setAttribute('opacity', p.onKb || side === 'R' ? (0.08 + p.lift * 0.015).toFixed(3) : 0);
  }

  els.mouse.setAttribute('transform', `translate(${mousePos.x.toFixed(2)} ${mousePos.y.toFixed(2)}) scale(${mouseDown ? 0.95 : 1})`);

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
document.addEventListener('mousedown', (e) => {
  if (e.button === 0 && e.target.closest?.('.hit')) {
    document.body.classList.add('dragging');
    window.deskCat.dragStart();
  }
});
document.addEventListener('mouseup', () => document.body.classList.remove('dragging'));

// ---------- boot ----------
buildKeyboard();
restR = keyCenter(keyEls.K);
kbMidX = (keyCenter(keyEls.Backquote).x + keyCenter(keyEls.Backspace).x) / 2;
paw.R.x = paw.R.tx = restR.x; paw.R.y = paw.R.ty = restR.y;

window.deskCat.onKey(onKey);
window.deskCat.onCursor(onCursor);
window.deskCat.onClick(onClick);
window.deskCat.onSettings((s) => {
  document.body.classList.toggle('no-caps', !s.showCaps);
  document.body.dataset.cat = s.cat === 'white' ? 'white' : 'black';
});
requestAnimationFrame(frame);
scheduleBlink();
