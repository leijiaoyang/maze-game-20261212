// input.js — keyboard and mouse state, translated into game intentions.
// Held keys drive smooth movement; discrete presses (flare, hint, pause…)
// are queued as named actions the world consumes once per frame.

const MOVE_KEYS = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
};

const ACTION_KEYS = {
  Space: 'flare',
  KeyH: 'hint',
  KeyP: 'pause',
  KeyM: 'mute',
  KeyR: 'restart',
  Enter: 'confirm',
  Escape: 'pause',
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = new Set();       // 'up' | 'down' | 'left' | 'right'
    this.dashHeld = false;
    this.actions = [];           // queued discrete action names
    this.clicks = [];            // queued {x, y} in canvas coordinates
    this.mouse = { x: 0, y: 0, inside: false };
    this.onFirstGesture = null;  // audio unlock hook, set by main

    window.addEventListener('keydown', (event) => {
      if (MOVE_KEYS[event.code] || event.code === 'Space') event.preventDefault();
      this.gesture();
      const move = MOVE_KEYS[event.code];
      if (move) this.held.add(move);
      if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') this.dashHeld = true;
      const action = ACTION_KEYS[event.code];
      if (action && !event.repeat) this.actions.push(action);
    });
    window.addEventListener('keyup', (event) => {
      const move = MOVE_KEYS[event.code];
      if (move) this.held.delete(move);
      if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') this.dashHeld = false;
    });
    window.addEventListener('blur', () => { this.held.clear(); this.dashHeld = false; });

    canvas.addEventListener('pointerdown', (event) => {
      this.gesture();
      const point = this.toCanvas(event);
      this.clicks.push(point);
    });
    canvas.addEventListener('pointermove', (event) => {
      const point = this.toCanvas(event);
      this.mouse.x = point.x; this.mouse.y = point.y; this.mouse.inside = true;
    });
    canvas.addEventListener('pointerleave', () => { this.mouse.inside = false; });
  }

  gesture() {
    if (this.onFirstGesture) { const hook = this.onFirstGesture; this.onFirstGesture = null; hook(); }
  }

  // Canvas is rendered at a fixed 1280x800 but may be CSS-scaled.
  toCanvas(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (this.canvas.width / rect.width),
      y: (event.clientY - rect.top) * (this.canvas.height / rect.height),
    };
  }

  // Unit movement vector from held keys (diagonals normalised).
  moveVector() {
    let x = 0, y = 0;
    if (this.held.has('left')) x -= 1;
    if (this.held.has('right')) x += 1;
    if (this.held.has('up')) y -= 1;
    if (this.held.has('down')) y += 1;
    if (x && y) { const inv = 1 / Math.SQRT2; x *= inv; y *= inv; }
    return { x, y };
  }

  drainActions() { const out = this.actions; this.actions = []; return out; }
  drainClicks() { const out = this.clicks; this.clicks = []; return out; }
}
