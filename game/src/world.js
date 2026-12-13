// world.js — the game state and its rules. No drawing happens here.
// A run is five labyrinths. In each: collect 3 star shards and the brass
// key, then open the gate before the candle-clock ends. Wisps patrol the
// corridors along real maze paths and hunt when they sense the lantern;
// a touch costs a heart and sends the bearer back to the entrance.

import { LEVELS, PLAYER, LANTERN, SCORE, RUN, WISP, BEST_KEY } from './config.js';
import { makeRng, levelSeed } from './random.js';
import { generateMaze, findPath, bfsDistances, deadEnds, farthestCell, cellIndex } from './maze.js';

export const PHASE = {
  TITLE: 'title', INTRO: 'intro', PLAYING: 'playing', PAUSED: 'paused',
  LEVEL_CLEAR: 'level-clear', GAME_OVER: 'game-over', VICTORY: 'victory',
};

export class World {
  constructor(seed, sound) {
    this.seed = seed >>> 0;
    this.sound = sound;
    this.phase = PHASE.TITLE;
    this.time = 0;               // seconds since boot (animation clock)
    this.best = loadBest();
    this.resetRun();
    this.loadLevel(0);           // staged behind the title screen
    this.phase = PHASE.TITLE;
  }

  resetRun() {
    this.levelIndex = 0;
    this.score = 0;
    this.hearts = RUN.hearts;
    this.hintsLeft = LANTERN.hintsPerRun;
    this.totalShards = 0;
    this.totalGems = 0;
    this.runSeconds = 0;
    this.muted = false;
    this.message = '';
    this.messageUntil = 0;
  }

  startRun() {
    this.resetRun();
    this.loadLevel(0);
    this.phase = PHASE.INTRO;
    this.introUntil = this.time + 2.6;
  }

  // ---- level construction -------------------------------------------------
  loadLevel(index) {
    this.levelIndex = index;
    const spec = LEVELS[index];
    this.spec = spec;
    const rng = makeRng(levelSeed(this.seed, index));
    this.maze = generateMaze(spec.cols, spec.rows, spec.loops, rng);
    this.start = { x: 0, y: spec.rows - 1 };
    const dist = bfsDistances(this.maze, this.start.x, this.start.y);

    // The gate stands at the far end of the labyrinth by corridor distance.
    const gate = farthestCell(this.maze, this.start.x, this.start.y);
    this.gate = { x: gate.x, y: gate.y, open: false, opening: 0 };

    // Shards hide in dead ends far from the entrance, spread apart.
    const taken = new Set([cellIndex(spec.cols, this.start.x, this.start.y),
                           cellIndex(spec.cols, gate.x, gate.y)]);
    const ends = rng.shuffle(deadEnds(this.maze)
      .filter((c) => dist[cellIndex(spec.cols, c.x, c.y)] >= 6));
    this.shards = [];
    for (const cell of ends) {
      if (this.shards.length >= RUN.shardsPerLevel) break;
      const i = cellIndex(spec.cols, cell.x, cell.y);
      if (taken.has(i)) continue;
      if (this.shards.some((s) => Math.abs(s.x - cell.x) + Math.abs(s.y - cell.y) < 5)) continue;
      taken.add(i);
      this.shards.push({ x: cell.x, y: cell.y, taken: false, phase: rng.range(0, 6.28) });
    }
    // Fallback if a small maze has too few dead ends: far random cells.
    while (this.shards.length < RUN.shardsPerLevel) {
      const cell = rng.pick(this.maze.cells);
      const i = cellIndex(spec.cols, cell.x, cell.y);
      if (taken.has(i) || dist[i] < 5) continue;
      taken.add(i);
      this.shards.push({ x: cell.x, y: cell.y, taken: false, phase: rng.range(0, 6.28) });
    }

    // The brass key: a distant cell, ideally not beside the gate.
    let keyCell = null;
    for (let tries = 0; tries < 200 && !keyCell; tries++) {
      const cell = rng.pick(this.maze.cells);
      const i = cellIndex(spec.cols, cell.x, cell.y);
      if (taken.has(i) || dist[i] < spec.cols * 0.55) continue;
      if (Math.abs(cell.x - gate.x) + Math.abs(cell.y - gate.y) < 4) continue;
      keyCell = cell;
    }
    keyCell = keyCell || farthestCell(this.maze, gate.x, gate.y, taken);
    taken.add(cellIndex(spec.cols, keyCell.x, keyCell.y));
    this.key = { x: keyCell.x, y: keyCell.y, taken: false };

    // Gems reward detours; a few sit in dead ends the shards did not use.
    this.gems = [];
    let guard = 400;
    while (this.gems.length < RUN.gemsPerLevel && guard-- > 0) {
      const cell = rng.pick(this.maze.cells);
      const i = cellIndex(spec.cols, cell.x, cell.y);
      if (taken.has(i) || dist[i] < 3) continue;
      taken.add(i);
      this.gems.push({ x: cell.x, y: cell.y, taken: false, phase: rng.range(0, 6.28) });
    }

    // Wisps start far from the entrance, each with its own patrol beat.
    this.wisps = [];
    for (let w = 0; w < spec.wisps; w++) {
      let home = null;
      for (let tries = 0; tries < 200 && !home; tries++) {
        const cell = rng.pick(this.maze.cells);
        if (dist[cellIndex(spec.cols, cell.x, cell.y)] >= spec.cols * 0.6) home = cell;
      }
      home = home || gate;
      this.wisps.push({
        x: home.x + 0.5, y: home.y + 0.5, home: { x: home.x, y: home.y },
        path: [], pathStep: 0, repathIn: rng.range(0, 0.5),
        hunting: false, phase: rng.range(0, 6.28), alarmCooldown: 0,
      });
    }

    this.player = {
      x: this.start.x + 0.5, y: this.start.y + 0.5,
      facing: 1, walkPhase: 0, moving: false, dashing: false,
      stamina: PLAYER.staminaMax, invulnerableUntil: 0, stepAccum: 0,
    };
    this.clickPath = null;       // A* route from a mouse click
    this.explored = new Set();   // cell indexes the lantern has revealed
    this.shardsHeld = 0;
    this.hasKey = false;
    this.secondsLeft = spec.seconds;
    this.flareUntil = 0;
    this.flareReadyAt = 0;
    this.hintPath = null;
    this.hintUntil = 0;
    this.particles = [];
    this.floaters = [];          // rising score labels
    this.shake = 0;
    this.lastTickSecond = Math.ceil(spec.seconds);
    this.revealAroundPlayer();
  }

  // ---- helpers ------------------------------------------------------------
  playerCell() {
    return {
      x: Math.min(this.spec.cols - 1, Math.max(0, Math.floor(this.player.x))),
      y: Math.min(this.spec.rows - 1, Math.max(0, Math.floor(this.player.y))),
    };
  }

  lightRadius() {
    return this.time < this.flareUntil ? LANTERN.flareCells : LANTERN.lightCells;
  }

  say(text, seconds = 3) { this.message = text; this.messageUntil = this.time + seconds; }

  addScore(points, atX, atY, label) {
    this.score = Math.max(0, this.score + points);
    if (label) this.floaters.push({ x: atX, y: atY, text: label, born: this.time });
  }

  burst(x, y, colour, count = 16, speed = 2.2) {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const v = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 0.6,
        born: this.time, life: 0.55 + Math.random() * 0.5, colour,
        size: 0.05 + Math.random() * 0.07,
      });
    }
  }

  revealAroundPlayer() {
    const radius = this.lightRadius();
    const pc = this.playerCell();
    const reach = Math.ceil(radius);
    for (let y = pc.y - reach; y <= pc.y + reach; y++) {
      for (let x = pc.x - reach; x <= pc.x + reach; x++) {
        if (x < 0 || y < 0 || x >= this.spec.cols || y >= this.spec.rows) continue;
        const dx = x + 0.5 - this.player.x, dy = y + 0.5 - this.player.y;
        if (dx * dx + dy * dy <= (radius + 0.4) * (radius + 0.4)) {
          this.explored.add(cellIndex(this.spec.cols, x, y));
        }
      }
    }
  }

  exploredFraction() {
    return this.explored.size / (this.spec.cols * this.spec.rows);
  }

  // The nearest unfinished objective, for hints and the side panel.
  nextObjective() {
    const pc = this.playerCell();
    const targets = [];
    for (const shard of this.shards) if (!shard.taken) targets.push({ kind: 'shard', ...shard });
    if (!this.hasKey) targets.push({ kind: 'key', ...this.key });
    if (!targets.length) targets.push({ kind: 'gate', ...this.gate });
    let best = null, bestPath = null;
    for (const target of targets) {
      const path = findPath(this.maze, pc.x, pc.y, target.x, target.y);
      if (path && (!bestPath || path.length < bestPath.length)) { best = target; bestPath = path; }
    }
    return { target: best, path: bestPath };
  }

  // ---- player actions -----------------------------------------------------
  tryFlare() {
    if (this.phase !== PHASE.PLAYING) return false;
    if (this.time < this.flareReadyAt) { this.say('The lantern is still gathering itself…', 1.4); return false; }
    this.flareUntil = this.time + LANTERN.flareSeconds;
    this.flareReadyAt = this.time + LANTERN.flareCooldown;
    this.addScore(-LANTERN.flareCost, this.player.x, this.player.y - 0.6, `-${LANTERN.flareCost}`);
    this.burst(this.player.x, this.player.y, '#ffd76a', 22, 3);
    this.revealAroundPlayer();
    this.sound.flare();
    return true;
  }

  tryHint() {
    if (this.phase !== PHASE.PLAYING) return false;
    if (this.hintsLeft <= 0) { this.say('No hints remain. Trust the lantern.', 2); return false; }
    const { path } = this.nextObjective();
    if (!path) return false;
    this.hintsLeft--;
    this.hintPath = path;
    this.hintUntil = this.time + LANTERN.hintSeconds;
    this.addScore(-LANTERN.hintCost, this.player.x, this.player.y - 0.6, `-${LANTERN.hintCost}`);
    this.sound.hint();
    return true;
  }

  // Click-to-move: A* to the clicked cell; the bearer walks the route and
  // any manual key press takes control back immediately.
  clickMove(cellX, cellY) {
    if (this.phase !== PHASE.PLAYING) return false;
    if (cellX < 0 || cellY < 0 || cellX >= this.spec.cols || cellY >= this.spec.rows) return false;
    const pc = this.playerCell();
    const path = findPath(this.maze, pc.x, pc.y, cellX, cellY);
    if (!path || path.length < 2) return false;
    this.clickPath = path.slice(1);
    this.sound.click();
    return true;
  }

  // ---- per-frame update ---------------------------------------------------
  update(dt, input) {
    this.time += dt;
    this.particles = this.particles.filter((p) => this.time - p.born < p.life);
    for (const p of this.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 2.4 * dt; }
    this.floaters = this.floaters.filter((f) => this.time - f.born < 1.15);
    this.shake = Math.max(0, this.shake - dt * 2.4);

    for (const action of input.drainActions()) this.handleAction(action);
    for (const click of input.drainClicks()) this.handleClick(click);

    if (this.phase === PHASE.INTRO && this.time >= this.introUntil) this.phase = PHASE.PLAYING;
    if (this.phase === PHASE.LEVEL_CLEAR && this.time >= this.clearUntil) {
      if (this.levelIndex + 1 >= LEVELS.length) this.finishRun(true);
      else { this.loadLevel(this.levelIndex + 1); this.phase = PHASE.INTRO; this.introUntil = this.time + 2.6; }
    }
    if (this.phase !== PHASE.PLAYING) return;

    this.runSeconds += dt;
    this.secondsLeft -= dt;
    const whole = Math.ceil(this.secondsLeft);
    if (whole !== this.lastTickSecond) {
      this.lastTickSecond = whole;
      if (whole <= 10 && whole > 0) this.sound.tick();
    }
    if (this.secondsLeft <= 0) { this.secondsLeft = 0; this.loseHeart('The candle-clock ran out.'); return; }

    this.movePlayer(dt, input);
    this.updateWisps(dt);
    this.checkPickups();
    this.checkGate();
    this.revealAroundPlayer();
  }

  handleAction(action) {
    if (action === 'mute') {
      this.muted = !this.muted;
      this.sound.setMuted(this.muted);
      this.say(this.muted ? 'Sound off (M)' : 'Sound on (M)', 1.6);
      return;
    }
    if (action === 'confirm') {
      if (this.phase === PHASE.TITLE || this.phase === PHASE.GAME_OVER || this.phase === PHASE.VICTORY) this.startRun();
      else if (this.phase === PHASE.INTRO) this.phase = PHASE.PLAYING;
      else if (this.phase === PHASE.LEVEL_CLEAR) this.clearUntil = this.time;
      return;
    }
    if (action === 'pause') {
      if (this.phase === PHASE.PLAYING) this.phase = PHASE.PAUSED;
      else if (this.phase === PHASE.PAUSED) this.phase = PHASE.PLAYING;
      return;
    }
    if (action === 'restart') {
      if (this.phase === PHASE.PLAYING || this.phase === PHASE.PAUSED) {
        // Restarting a labyrinth keeps score and hearts; the clock resets.
        const keepScore = this.score, keepHearts = this.hearts;
        this.loadLevel(this.levelIndex);
        this.score = keepScore; this.hearts = keepHearts;
        this.phase = PHASE.INTRO; this.introUntil = this.time + 1.6;
        this.say('The labyrinth reshapes itself…', 2);
      } else if (this.phase === PHASE.GAME_OVER || this.phase === PHASE.VICTORY) this.startRun();
      return;
    }
    if (action === 'flare') this.tryFlare();
    if (action === 'hint') this.tryHint();
  }

  handleClick(click) {
    // main.js converts canvas pixels to a maze cell before queueing clicks
    // through window.maze; here clicks arrive pre-converted as {cellX, cellY}
    // or as raw pixels handled by the renderer layout hook.
    if (this.phase === PHASE.TITLE || this.phase === PHASE.GAME_OVER || this.phase === PHASE.VICTORY) {
      this.startRun();
      return;
    }
    if (click.cellX !== undefined) this.clickMove(click.cellX, click.cellY);
  }

  movePlayer(dt, input) {
    const player = this.player;
    const manual = input.moveVector();
    let vx = manual.x, vy = manual.y;
    if (vx || vy) this.clickPath = null;      // keys override click routes
    else if (this.clickPath && this.clickPath.length) {
      const waypoint = this.clickPath[0];
      const dx = waypoint.x + 0.5 - player.x, dy = waypoint.y + 0.5 - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.09) this.clickPath.shift();
      else { vx = dx / dist; vy = dy / dist; }
      if (!this.clickPath.length) this.clickPath = null;
    }

    const wantsDash = input.dashHeld && (vx || vy) && player.stamina > 1;
    player.dashing = wantsDash;
    if (wantsDash) player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * dt);
    else player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);

    const speed = PLAYER.speedCells * (wantsDash ? PLAYER.dashMultiplier : 1);
    player.moving = Boolean(vx || vy);
    if (player.moving) {
      if (vx) player.facing = vx > 0 ? 1 : -1;
      player.walkPhase += dt * (wantsDash ? 13 : 9);
      player.stepAccum += speed * dt;
      if (player.stepAccum > 0.55) { player.stepAccum = 0; this.sound.footstep(); }
      if (wantsDash && Math.random() < 0.5) {
        this.particles.push({
          x: player.x, y: player.y + 0.25, vx: -vx * 0.8, vy: 0.4,
          born: this.time, life: 0.4, colour: '#ffe9a8', size: 0.06,
        });
      }
    }
    player.x += vx * speed * dt;
    player.y += vy * speed * dt;
    this.collideWithWalls(player, PLAYER.radiusCells);
  }

  // Circle-versus-wall-segment collision: push the circle out of every
  // nearby wall segment. Two passes settle corners cleanly.
  collideWithWalls(body, radius) {
    for (let pass = 0; pass < 2; pass++) {
      const cx = Math.floor(body.x), cy = Math.floor(body.y);
      for (let y = cy - 1; y <= cy + 1; y++) {
        for (let x = cx - 1; x <= cx + 1; x++) {
          if (x < 0 || y < 0 || x >= this.spec.cols || y >= this.spec.rows) continue;
          const cell = this.maze.at(x, y);
          if (cell.walls.N) this.pushOut(body, radius, x, y, x + 1, y);
          if (cell.walls.W) this.pushOut(body, radius, x, y, x, y + 1);
          if (y === this.spec.rows - 1 && cell.walls.S) this.pushOut(body, radius, x, y + 1, x + 1, y + 1);
          if (x === this.spec.cols - 1 && cell.walls.E) this.pushOut(body, radius, x + 1, y, x + 1, y + 1);
        }
      }
    }
    body.x = Math.min(this.spec.cols - radius, Math.max(radius, body.x));
    body.y = Math.min(this.spec.rows - radius, Math.max(radius, body.y));
  }

  pushOut(body, radius, ax, ay, bx, by) {
    const abx = bx - ax, aby = by - ay;
    const t = Math.min(1, Math.max(0, ((body.x - ax) * abx + (body.y - ay) * aby) / (abx * abx + aby * aby)));
    const px = ax + abx * t, py = ay + aby * t;
    let dx = body.x - px, dy = body.y - py;
    const dist = Math.hypot(dx, dy);
    if (dist >= radius) return;
    if (dist < 1e-6) { dx = 0; dy = -1; }
    else { dx /= dist; dy /= dist; }
    body.x = px + dx * radius;
    body.y = py + dy * radius;
  }

  updateWisps(dt) {
    const pc = this.playerCell();
    for (const wisp of this.wisps) {
      wisp.alarmCooldown = Math.max(0, wisp.alarmCooldown - dt);
      wisp.repathIn -= dt;
      const wispCell = { x: Math.floor(wisp.x), y: Math.floor(wisp.y) };
      if (wisp.repathIn <= 0) {
        wisp.repathIn = WISP.repathSeconds;
        const toPlayer = findPath(this.maze, wispCell.x, wispCell.y, pc.x, pc.y);
        const hunting = toPlayer && toPlayer.length - 1 <= WISP.sightCells;
        if (hunting && !wisp.hunting && wisp.alarmCooldown <= 0) {
          this.sound.wispAlarm();
          wisp.alarmCooldown = 4;
          this.say('A wisp has your scent!', 1.8);
        }
        wisp.hunting = Boolean(hunting);
        if (hunting) { wisp.path = toPlayer.slice(1); }
        else if (!wisp.path.length) {
          // Patrol: drift to a far cell, then home, forever.
          const target = wispCell.x === wisp.home.x && wispCell.y === wisp.home.y
            ? farthestCell(this.maze, wisp.home.x, wisp.home.y) : wisp.home;
          const route = findPath(this.maze, wispCell.x, wispCell.y, target.x, target.y);
          wisp.path = route ? route.slice(1) : [];
        }
      }
      if (wisp.path.length) {
        const waypoint = wisp.path[0];
        const dx = waypoint.x + 0.5 - wisp.x, dy = waypoint.y + 0.5 - wisp.y;
        const dist = Math.hypot(dx, dy);
        const speed = this.spec.wispSpeed * (wisp.hunting ? WISP.huntMultiplier : 1);
        if (dist < 0.08) wisp.path.shift();
        else { wisp.x += (dx / dist) * speed * dt; wisp.y += (dy / dist) * speed * dt; }
      }
      const dx = wisp.x - this.player.x, dy = wisp.y - this.player.y;
      if (Math.hypot(dx, dy) < WISP.catchCells && this.time >= this.player.invulnerableUntil) {
        this.loseHeart('The wisp snuffed your lantern!');
        return;
      }
    }
  }

  checkPickups() {
    const near = (item) => Math.hypot(item.x + 0.5 - this.player.x, item.y + 0.5 - this.player.y) < 0.55;
    for (const gem of this.gems) {
      if (!gem.taken && near(gem)) {
        gem.taken = true; this.totalGems++;
        this.addScore(SCORE.gem, gem.x + 0.5, gem.y + 0.2, `+${SCORE.gem}`);
        this.burst(gem.x + 0.5, gem.y + 0.5, '#7de8c3', 10, 1.6);
        this.sound.gem();
      }
    }
    for (const shard of this.shards) {
      if (!shard.taken && near(shard)) {
        shard.taken = true; this.shardsHeld++; this.totalShards++;
        this.addScore(SCORE.shard, shard.x + 0.5, shard.y + 0.1, `+${SCORE.shard} shard`);
        this.burst(shard.x + 0.5, shard.y + 0.5, '#ffe27a', 24, 2.6);
        this.say(this.shardsHeld >= RUN.shardsPerLevel
          ? 'All three shards! Now the brass key and the gate.'
          : `Star shard ${this.shardsHeld} of ${RUN.shardsPerLevel}.`, 2.6);
        this.sound.shard();
      }
    }
    if (!this.key.taken && near(this.key)) {
      this.key.taken = true; this.hasKey = true;
      this.addScore(SCORE.key, this.key.x + 0.5, this.key.y + 0.1, `+${SCORE.key} key`);
      this.burst(this.key.x + 0.5, this.key.y + 0.5, '#ffb84d', 20, 2.2);
      this.say(this.shardsHeld >= RUN.shardsPerLevel
        ? 'The brass key! The gate will open now.'
        : 'The brass key. The shards still call…', 2.6);
      this.sound.key();
    }
  }

  checkGate() {
    const pc = this.playerCell();
    if (pc.x !== this.gate.x || pc.y !== this.gate.y || this.gate.open) return;
    const dx = this.gate.x + 0.5 - this.player.x, dy = this.gate.y + 0.5 - this.player.y;
    if (Math.hypot(dx, dy) > 0.62) return;
    if (this.shardsHeld < RUN.shardsPerLevel || !this.hasKey) {
      if (this.time >= (this.lockedSayAt || 0)) {
        this.lockedSayAt = this.time + 2.4;
        const missing = [];
        if (this.shardsHeld < RUN.shardsPerLevel) missing.push(`${RUN.shardsPerLevel - this.shardsHeld} shard(s)`);
        if (!this.hasKey) missing.push('the brass key');
        this.say(`The gate is sealed. Still needed: ${missing.join(' and ')}.`, 2.6);
        this.sound.locked();
      }
      return;
    }
    this.gate.open = true;
    const timeBonus = Math.round(this.secondsLeft) * SCORE.timeBonusPerSecond;
    this.addScore(SCORE.gate + timeBonus, this.gate.x + 0.5, this.gate.y + 0.1,
      `+${SCORE.gate + timeBonus} gate`);
    this.burst(this.gate.x + 0.5, this.gate.y + 0.5, '#ffd76a', 42, 3.4);
    this.burst(this.gate.x + 0.5, this.gate.y + 0.5, '#ffffff', 24, 2.2);
    this.sound.gateOpen();
    this.phase = PHASE.LEVEL_CLEAR;
    this.clearUntil = this.time + 2.4;
    this.clearBonus = timeBonus;
  }

  loseHeart(reason) {
    this.hearts--;
    this.shake = 1;
    this.sound.hurt();
    if (this.hearts <= 0) { this.finishRun(false, reason); return; }
    this.say(`${reason} ${this.hearts} heart(s) remain.`, 3);
    // Back to the entrance, briefly untouchable; wisps lose the scent.
    this.player.x = this.start.x + 0.5;
    this.player.y = this.start.y + 0.5;
    this.player.invulnerableUntil = this.time + PLAYER.invulnerableSeconds;
    this.clickPath = null;
    for (const wisp of this.wisps) { wisp.path = []; wisp.hunting = false; wisp.repathIn = 0.8; }
    if (this.secondsLeft <= 0) this.secondsLeft = Math.ceil(this.spec.seconds * 0.45);
    this.revealAroundPlayer();
  }

  finishRun(won, reason = '') {
    if (won) {
      this.addScore(this.hearts * SCORE.heartBonus, this.player.x, this.player.y - 0.8,
        `+${this.hearts * SCORE.heartBonus} hearts`);
      this.sound.victory();
      this.phase = PHASE.VICTORY;
    } else {
      this.sound.gameOver();
      this.phase = PHASE.GAME_OVER;
    }
    this.endReason = reason;
    if (this.score > this.best) {
      this.best = this.score;
      try { localStorage.setItem(BEST_KEY, String(this.best)); } catch { /* private mode */ }
    }
  }
}

function loadBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
