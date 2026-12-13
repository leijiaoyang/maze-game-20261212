// render.js — all drawing. The maze is painted cell by cell with themed,
// code-drawn walls (hedge, stone, ember rock, ice, observatory marble),
// a radial lantern light with remembered corridors beyond it, an explored-
// area minimap, and a HUD that keeps score, hearts, shards, key and the
// candle-clock readable at a glance — including shrunk in a contact sheet.

import { VIEW, MAZE_BOX, PANEL, HUD_H, LEVELS, RUN, LANTERN } from './config.js';
import { PHASE, formatClock } from './world.js';
import { hash2 } from './random.js';
import { cellIndex } from './maze.js';

// Pixel geometry of the current maze inside MAZE_BOX (shared with clicks).
export function mazeLayout(spec) {
  const cell = Math.floor(Math.min(MAZE_BOX.w / spec.cols, MAZE_BOX.h / spec.rows));
  const w = cell * spec.cols, h = cell * spec.rows;
  return { cell, x: MAZE_BOX.x + Math.floor((MAZE_BOX.w - w) / 2),
           y: MAZE_BOX.y + Math.floor((MAZE_BOX.h - h) / 2), w, h };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dark = document.createElement('canvas');
    this.dark.width = VIEW.width; this.dark.height = VIEW.height;
  }

  draw(world) {
    const { ctx } = this;
    const theme = world.spec.theme;
    ctx.save();
    if (world.shake > 0) {
      const s = world.shake * 7;
      ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    }
    this.drawBackdrop(world, theme);
    this.drawMaze(world, theme);
    this.drawDarkness(world, theme);
    this.drawParticles(world);
    ctx.restore();
    this.drawHud(world, theme);
    this.drawPanel(world, theme);
    if (world.phase === PHASE.TITLE) this.drawTitle(world);
    if (world.phase === PHASE.INTRO) this.drawIntro(world);
    if (world.phase === PHASE.PAUSED) this.drawOverlay(world, 'Paused',
      'The lantern waits. P resumes · R restarts this labyrinth · M sound');
    if (world.phase === PHASE.LEVEL_CLEAR) this.drawLevelClear(world);
    if (world.phase === PHASE.GAME_OVER) this.drawEnd(world, false);
    if (world.phase === PHASE.VICTORY) this.drawEnd(world, true);
    this.drawMessage(world);
  }

  drawBackdrop(world, theme) {
    const { ctx } = this;
    const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
    grad.addColorStop(0, theme.sky);
    grad.addColorStop(1, '#05070d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    // Faint stars / motes behind everything, denser in later labyrinths.
    ctx.fillStyle = 'rgba(255,244,200,0.5)';
    for (let i = 0; i < 90; i++) {
      const x = hash2(i, 7, world.levelIndex) * VIEW.width;
      const y = hash2(i, 13, world.levelIndex) * VIEW.height;
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(world.time * 0.7 + i));
      ctx.globalAlpha = 0.16 * tw;
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  drawMaze(world, theme) {
    const { ctx } = this;
    const L = mazeLayout(world.spec);
    this.layout = L;
    const { cols, rows } = world.spec;

    // Frame and floor.
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(ctx, L.x - 10, L.y - 10, L.w + 20, L.h + 20, 14); ctx.fill();
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const px = L.x + x * L.cell, py = L.y + y * L.cell;
        ctx.fillStyle = (x + y) % 2 ? theme.floorA : theme.floorB;
        ctx.fillRect(px, py, L.cell, L.cell);
        // Floor detail: a worn tile inset and the odd speck/crack.
        ctx.strokeStyle = theme.floorLine;
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 2.5, py + 2.5, L.cell - 5, L.cell - 5);
        const h = hash2(x, y, world.levelIndex * 31 + 5);
        if (h > 0.72) {
          ctx.fillStyle = theme.speck;
          ctx.globalAlpha = 0.20;
          ctx.beginPath();
          ctx.arc(px + L.cell * (0.25 + h * 0.5), py + L.cell * (0.3 + (h - 0.72) * 1.6),
                  Math.max(1.4, L.cell * 0.045), 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
    }

    // Entrance marker.
    this.drawEntrance(world, L, theme);
    // Route trails under the items: hint path and click-to-move path.
    if (world.hintPath && world.time < world.hintUntil) {
      this.drawTrail(world, L, world.hintPath, 'rgba(255,215,106,0.85)', true);
    }
    if (world.clickPath && world.clickPath.length) {
      const pc = world.playerCell();
      this.drawTrail(world, L, [pc, ...world.clickPath], 'rgba(160,220,255,0.55)', false);
    }

    for (const gem of world.gems) if (!gem.taken) this.drawGem(world, L, gem);
    for (const shard of world.shards) if (!shard.taken) this.drawShard(world, L, shard);
    if (!world.key.taken) this.drawKey(world, L, world.key.x, world.key.y, 1);
    this.drawGate(world, L, theme);
    for (const wisp of world.wisps) this.drawWisp(world, L, wisp);
    this.drawPlayer(world, L);
    this.drawWalls(world, L, theme);
  }

  // Walls are drawn after the actors so corridor edges overlap feet and
  // lantern, giving the maze its carved, top-down depth.
  drawWalls(world, L, theme) {
    const { ctx } = this;
    const { cols, rows } = world.spec;
    const t = Math.max(5, L.cell * 0.20);   // wall thickness
    const segments = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const cell = world.maze.at(x, y);
        if (cell.walls.N) segments.push([x, y, x + 1, y]);
        if (cell.walls.W) segments.push([x, y, x, y + 1]);
        if (y === rows - 1 && cell.walls.S) segments.push([x, y + 1, x + 1, y + 1]);
        if (x === cols - 1 && cell.walls.E) segments.push([x + 1, y, x + 1, y + 1]);
      }
    }
    ctx.lineCap = 'round';
    // Shadow pass, body pass, lit top pass: three strokes per segment.
    const passes = [
      { style: 'rgba(0,0,0,0.5)', width: t + 4, dy: 3 },
      { style: theme.wallDark, width: t + 2, dy: 1 },
      { style: theme.wall, width: t, dy: 0 },
      { style: theme.wallTop, width: Math.max(2, t * 0.42), dy: -t * 0.22 },
    ];
    for (const pass of passes) {
      ctx.strokeStyle = pass.style;
      ctx.lineWidth = pass.width;
      ctx.beginPath();
      for (const [ax, ay, bx, by] of segments) {
        ctx.moveTo(L.x + ax * L.cell, L.y + ay * L.cell + pass.dy);
        ctx.lineTo(L.x + bx * L.cell, L.y + by * L.cell + pass.dy);
      }
      ctx.stroke();
    }
    // Speckle along the walls: leaves, grit, embers, frost, star-dust.
    ctx.fillStyle = theme.speck;
    for (const [ax, ay, bx, by] of segments) {
      const horizontal = ay === by;
      for (let s = 0; s < 3; s++) {
        const h = hash2(ax * 3 + s, ay * 5 + (horizontal ? 1 : 2), world.levelIndex * 17);
        if (h < 0.45) continue;
        const along = 0.15 + h * 0.7;
        const px = L.x + (ax + (bx - ax) * along) * L.cell;
        const py = L.y + (ay + (by - ay) * along) * L.cell - t * 0.18;
        ctx.globalAlpha = 0.35 + h * 0.4;
        ctx.beginPath();
        ctx.arc(px, py, 1.3 + h * 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  drawTrail(world, L, path, colour, dashed) {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.max(3, L.cell * 0.14);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (dashed) ctx.setLineDash([2, L.cell * 0.42]);
    ctx.beginPath();
    path.forEach((cell, i) => {
      const px = L.x + (cell.x + 0.5) * L.cell, py = L.y + (cell.y + 0.5) * L.cell;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
    const end = path[path.length - 1];
    ctx.setLineDash([]);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(L.x + (end.x + 0.5) * L.cell, L.y + (end.y + 0.5) * L.cell,
            L.cell * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawEntrance(world, L, theme) {
    const { ctx } = this;
    const px = L.x + (world.start.x + 0.5) * L.cell;
    const py = L.y + (world.start.y + 0.5) * L.cell;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,233,168,0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.arc(px, py, L.cell * 0.38, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,233,168,0.9)';
    ctx.font = `bold ${Math.max(9, L.cell * 0.3)}px Georgia, serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('IN', px, py);
    ctx.restore();
  }

  drawGem(world, L, gem) {
    const { ctx } = this;
    const bob = Math.sin(world.time * 2.4 + gem.phase) * L.cell * 0.05;
    const px = L.x + (gem.x + 0.5) * L.cell, py = L.y + (gem.y + 0.5) * L.cell + bob;
    const r = L.cell * 0.20;
    ctx.save();
    glow(ctx, px, py, r * 2.6, 'rgba(94,234,190,0.35)');
    ctx.fillStyle = '#5eeabe';
    ctx.strokeStyle = '#d9fff1'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(px, py - r); ctx.lineTo(px + r * 0.72, py); ctx.lineTo(px, py + r);
    ctx.lineTo(px - r * 0.72, py); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(px - r * 0.25, py - r * 0.3, r * 0.18, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  drawShard(world, L, shard) {
    const { ctx } = this;
    const bob = Math.sin(world.time * 2 + shard.phase) * L.cell * 0.06;
    const px = L.x + (shard.x + 0.5) * L.cell, py = L.y + (shard.y + 0.5) * L.cell + bob;
    const r = L.cell * 0.34;
    ctx.save();
    glow(ctx, px, py, r * 3.1, 'rgba(255,215,106,0.45)');
    star(ctx, px, py, r, r * 0.45, world.time * 0.7 + shard.phase);
    ctx.fillStyle = '#ffd76a'; ctx.fill();
    ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#fffbe8';
    ctx.beginPath(); ctx.arc(px, py, r * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  drawKey(world, L, cellX, cellY, scale) {
    const { ctx } = this;
    const bob = Math.sin(world.time * 2.2) * L.cell * 0.05;
    const px = L.x + (cellX + 0.5) * L.cell, py = L.y + (cellY + 0.5) * L.cell + bob;
    const r = L.cell * 0.30 * scale;
    ctx.save();
    glow(ctx, px, py, r * 3, 'rgba(255,184,77,0.5)');
    ctx.strokeStyle = '#ffb84d'; ctx.lineWidth = Math.max(3, L.cell * 0.11);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(px - r * 0.55, py, r * 0.52, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px - r * 0.05, py); ctx.lineTo(px + r * 1.05, py);
    ctx.moveTo(px + r * 0.72, py); ctx.lineTo(px + r * 0.72, py + r * 0.5);
    ctx.moveTo(px + r * 1.05, py); ctx.lineTo(px + r * 1.05, py + r * 0.62);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,243,196,0.9)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(px - r * 0.55, py, r * 0.52, Math.PI * 0.9, Math.PI * 1.7); ctx.stroke();
    ctx.restore();
  }

  drawGate(world, L, theme) {
    const { ctx } = this;
    const px = L.x + world.gate.x * L.cell, py = L.y + world.gate.y * L.cell;
    const c = L.cell;
    const ready = world.shardsHeld >= RUN.shardsPerLevel && world.hasKey;
    ctx.save();
    // Archway backdrop and glow: gold when ready, cold grey while sealed.
    glow(ctx, px + c / 2, py + c / 2, c * 1.5,
         ready || world.gate.open ? 'rgba(255,215,106,0.55)' : 'rgba(140,160,200,0.30)');
    ctx.fillStyle = '#10131f';
    roundRect(ctx, px + c * 0.08, py + c * 0.04, c * 0.84, c * 0.92, c * 0.3); ctx.fill();
    ctx.strokeStyle = ready || world.gate.open ? '#ffd76a' : '#8fa3c4';
    ctx.lineWidth = Math.max(2.5, c * 0.09);
    roundRect(ctx, px + c * 0.08, py + c * 0.04, c * 0.84, c * 0.92, c * 0.3); ctx.stroke();
    if (world.gate.open) {
      const grad = ctx.createRadialGradient(px + c / 2, py + c / 2, 2, px + c / 2, py + c / 2, c * 0.55);
      grad.addColorStop(0, '#fffbe8'); grad.addColorStop(1, 'rgba(255,215,106,0.15)');
      ctx.fillStyle = grad;
      roundRect(ctx, px + c * 0.16, py + c * 0.12, c * 0.68, c * 0.8, c * 0.24); ctx.fill();
    } else {
      // Portcullis bars and a padlock that turns gold when it can open.
      ctx.strokeStyle = '#aebdd6'; ctx.lineWidth = Math.max(2, c * 0.07);
      for (let i = 0; i < 4; i++) {
        const bx = px + c * (0.26 + i * 0.16);
        ctx.beginPath(); ctx.moveTo(bx, py + c * 0.14); ctx.lineTo(bx, py + c * 0.88); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(px + c * 0.16, py + c * 0.42); ctx.lineTo(px + c * 0.84, py + c * 0.42); ctx.stroke();
      const lx = px + c / 2, ly = py + c * 0.60;
      ctx.strokeStyle = ready ? '#ffd76a' : '#c8d4ea'; ctx.lineWidth = Math.max(2.5, c * 0.08);
      ctx.beginPath(); ctx.arc(lx, ly - c * 0.08, c * 0.13, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = ready ? '#ffb84d' : '#5b6b8c';
      roundRect(ctx, lx - c * 0.17, ly - c * 0.08, c * 0.34, c * 0.30, 4); ctx.fill();
      ctx.fillStyle = '#10131f';
      ctx.beginPath(); ctx.arc(lx, ly + c * 0.05, c * 0.05, 0, Math.PI * 2); ctx.fill();
    }
    // "EXIT" banner above the arch so the goal reads at thumbnail size.
    ctx.font = `bold ${Math.max(10, c * 0.34)}px Georgia, serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const label = world.gate.open ? 'OPEN!' : 'EXIT';
    const w = ctx.measureText(label).width + 12;
    // Top-row gates get their banner under the arch, never clipped by HUD.
    const bannerY = world.gate.y === 0 ? py + c * 0.94 : py - c * 0.30;
    ctx.fillStyle = ready || world.gate.open ? '#ffd76a' : '#22304d';
    roundRect(ctx, px + c / 2 - w / 2, bannerY, w, c * 0.36, 6); ctx.fill();
    ctx.fillStyle = ready || world.gate.open ? '#3a2a05' : '#dbe7ff';
    ctx.fillText(label, px + c / 2, bannerY + c * 0.19);
    ctx.restore();
  }

  drawWisp(world, L, wisp) {
    const { ctx } = this;
    const px = L.x + wisp.x * L.cell;
    const py = L.y + wisp.y * L.cell + Math.sin(world.time * 3 + wisp.phase) * L.cell * 0.06;
    const r = L.cell * 0.36;
    ctx.save();
    glow(ctx, px, py, r * 3.2, wisp.hunting ? 'rgba(255,92,92,0.55)' : 'rgba(150,180,255,0.45)');
    // Flame body with a wavering tail.
    const grad = ctx.createRadialGradient(px, py - r * 0.2, r * 0.1, px, py, r * 1.25);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.35, wisp.hunting ? '#ffb3a0' : '#cfe2ff');
    grad.addColorStop(1, wisp.hunting ? 'rgba(255,70,60,0.05)' : 'rgba(110,150,255,0.05)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(px, py - r * 1.25);
    ctx.bezierCurveTo(px + r * 0.95, py - r * 0.5, px + r * 0.8, py + r * 0.55, px + r * 0.3, py + r * 0.95);
    ctx.quadraticCurveTo(px, py + r * 0.55, px - r * 0.3, py + r * 0.95);
    ctx.bezierCurveTo(px - r * 0.8, py + r * 0.55, px - r * 0.95, py - r * 0.5, px, py - r * 1.25);
    ctx.fill();
    // Eyes: calm dots, angry slashes while hunting.
    ctx.fillStyle = '#14213d';
    if (wisp.hunting) {
      ctx.strokeStyle = '#7a130d'; ctx.lineWidth = Math.max(2, r * 0.16); ctx.lineCap = 'round';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(px + s * r * 0.42 - r * 0.16, py - r * 0.34);
        ctx.lineTo(px + s * r * 0.42 + r * 0.16, py - r * 0.12);
        ctx.stroke();
      }
      ctx.fillStyle = '#7a130d';
      ctx.beginPath(); ctx.ellipse(px, py + r * 0.28, r * 0.18, r * 0.24, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.arc(px + s * r * 0.32, py - r * 0.18, r * 0.11, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = '#14213d'; ctx.lineWidth = Math.max(1.6, r * 0.1);
      ctx.beginPath(); ctx.arc(px, py + r * 0.16, r * 0.22, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    }
    ctx.restore();
  }

  drawPlayer(world, L) {
    const { ctx } = this;
    const p = world.player;
    const invulnerable = world.time < p.invulnerableUntil;
    if (invulnerable && Math.floor(world.time * 10) % 2 === 0) ctx.globalAlpha = 0.45;
    const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * L.cell * 0.07 : Math.sin(world.time * 2) * L.cell * 0.02;
    const px = L.x + p.x * L.cell, py = L.y + p.y * L.cell - bob;
    const r = L.cell * 0.34;
    ctx.save();
    // Shadow, cloak, hood, face, scarf.
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(px, L.y + p.y * L.cell + r * 0.95, r * 0.85, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    glow(ctx, px + p.facing * r * 1.15, py + r * 0.25, r * 3.4, 'rgba(255,205,92,0.5)');
    const cloak = ctx.createLinearGradient(px, py - r, px, py + r * 1.2);
    cloak.addColorStop(0, '#2f6f8f'); cloak.addColorStop(1, '#17435e');
    ctx.fillStyle = cloak;
    ctx.beginPath();
    ctx.moveTo(px, py - r * 1.15);
    ctx.bezierCurveTo(px + r * 0.95, py - r * 0.7, px + r * 0.9, py + r * 0.7, px + r * 0.62, py + r * 1.15);
    ctx.lineTo(px - r * 0.62, py + r * 1.15);
    ctx.bezierCurveTo(px - r * 0.9, py + r * 0.7, px - r * 0.95, py - r * 0.7, px, py - r * 1.15);
    ctx.fill();
    ctx.strokeStyle = '#0e2c40'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#ffd9b0';
    ctx.beginPath(); ctx.arc(px, py - r * 0.52, r * 0.46, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#123a52';
    ctx.beginPath(); ctx.arc(px, py - r * 0.66, r * 0.52, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
    ctx.fillStyle = '#20303f';
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.arc(px + s * r * 0.17 + p.facing * r * 0.06, py - r * 0.5, r * 0.065, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#a8552f'; ctx.lineWidth = Math.max(2, r * 0.22); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px - r * 0.4, py - r * 0.08); ctx.lineTo(px + r * 0.42, py + r * 0.05); ctx.stroke();
    // The lantern itself, swung ahead of the bearer.
    const lx = px + p.facing * r * 1.15, ly = py + r * 0.28 + Math.sin(world.time * 3.2) * r * 0.08;
    ctx.strokeStyle = '#5b4326'; ctx.lineWidth = Math.max(2, r * 0.12);
    ctx.beginPath(); ctx.moveTo(px + p.facing * r * 0.55, py + r * 0.1); ctx.lineTo(lx, ly - r * 0.42); ctx.stroke();
    ctx.fillStyle = '#3a2c18';
    roundRect(ctx, lx - r * 0.34, ly - r * 0.46, r * 0.68, r * 0.92, 4); ctx.fill();
    const flame = ctx.createRadialGradient(lx, ly, 1, lx, ly, r * 0.42);
    flame.addColorStop(0, '#fffbe8'); flame.addColorStop(0.55, '#ffd76a'); flame.addColorStop(1, 'rgba(255,150,50,0.25)');
    ctx.fillStyle = flame;
    roundRect(ctx, lx - r * 0.24, ly - r * 0.34, r * 0.48, r * 0.68, 3); ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // Lantern darkness: explored cells stay dimly visible (the map fills as
  // you go), unexplored cells sink into fog, and a radial gradient carves
  // the bright pool around the bearer. Objectives glint through dim areas
  // only once their cell has been explored.
  drawDarkness(world, theme) {
    if (world.phase === PHASE.TITLE) return;   // title shows the full maze
    const { ctx } = this;
    const L = this.layout;
    const dctx = this.dark.getContext('2d');
    dctx.clearRect(0, 0, VIEW.width, VIEW.height);
    dctx.fillStyle = `rgba(${theme.fog},0.94)`;
    dctx.fillRect(L.x - 12, L.y - 12, L.w + 24, L.h + 24);
    dctx.globalCompositeOperation = 'destination-out';
    // Explored cells: cut most of the fog away, leaving a dim memory.
    dctx.fillStyle = 'rgba(0,0,0,0.62)';
    for (const index of world.explored) {
      const x = index % world.spec.cols, y = Math.floor(index / world.spec.cols);
      dctx.fillRect(L.x + x * L.cell - 1, L.y + y * L.cell - 1, L.cell + 2, L.cell + 2);
    }
    // The lantern pool itself: fully clear at the centre, fading out.
    const px = L.x + world.player.x * L.cell, py = L.y + world.player.y * L.cell;
    const radius = world.lightRadius() * L.cell;
    const grad = dctx.createRadialGradient(px, py, radius * 0.25, px, py, radius);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(0.72, 'rgba(0,0,0,0.92)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    dctx.fillStyle = grad;
    dctx.beginPath(); dctx.arc(px, py, radius, 0, Math.PI * 2); dctx.fill();
    // Gate beacon: a soft cut so the exit is findable once explored, and a
    // faint shimmer even before, rewarding the search.
    const gx = L.x + (world.gate.x + 0.5) * L.cell, gy = L.y + (world.gate.y + 0.5) * L.cell;
    const gateExplored = world.explored.has(cellIndex(world.spec.cols, world.gate.x, world.gate.y));
    const gGrad = dctx.createRadialGradient(gx, gy, 2, gx, gy, L.cell * 1.5);
    gGrad.addColorStop(0, `rgba(0,0,0,${gateExplored ? 0.85 : 0.38})`);
    gGrad.addColorStop(1, 'rgba(0,0,0,0)');
    dctx.fillStyle = gGrad;
    dctx.beginPath(); dctx.arc(gx, gy, L.cell * 1.5, 0, Math.PI * 2); dctx.fill();
    dctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.dark, 0, 0);
    // Warm tint inside the light pool.
    const warm = ctx.createRadialGradient(px, py, 4, px, py, radius);
    warm.addColorStop(0, 'rgba(255,205,92,0.20)');
    warm.addColorStop(1, 'rgba(255,205,92,0)');
    ctx.fillStyle = warm;
    ctx.beginPath(); ctx.arc(px, py, radius, 0, Math.PI * 2); ctx.fill();
    // Re-draw the bearer and nearby objectives above the fog so they pop.
    this.drawPlayer(world, L);
    for (const shard of world.shards) {
      if (!shard.taken && nearCell(world, shard, 4)) this.drawShard(world, L, shard);
    }
    if (!world.key.taken && nearCell(world, world.key, 4)) this.drawKey(world, L, world.key.x, world.key.y, 1);
    if (gateExplored || nearCell(world, world.gate, 5)) this.drawGate(world, L, theme);
    for (const wisp of world.wisps) {
      if (Math.hypot(wisp.x - world.player.x, wisp.y - world.player.y) < world.lightRadius() + 0.6) {
        this.drawWisp(world, L, wisp);
      }
    }
  }

  drawParticles(world) {
    const { ctx } = this;
    const L = this.layout;
    if (!L) return;
    for (const p of world.particles) {
      const age = (world.time - p.born) / p.life;
      ctx.globalAlpha = Math.max(0, 1 - age);
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(L.x + p.x * L.cell, L.y + p.y * L.cell, Math.max(1.2, p.size * L.cell), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.font = 'bold 17px Georgia, serif';
    ctx.textAlign = 'center';
    for (const f of world.floaters) {
      const age = world.time - f.born;
      ctx.globalAlpha = Math.max(0, 1 - age / 1.15);
      ctx.fillStyle = '#ffe9a8';
      ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 3;
      const px = L.x + f.x * L.cell, py = L.y + f.y * L.cell - age * 42;
      ctx.strokeText(f.text, px, py);
      ctx.fillText(f.text, px, py);
    }
    ctx.globalAlpha = 1;
  }

  drawHud(world, theme) {
    const { ctx } = this;
    ctx.save();
    ctx.fillStyle = 'rgba(8,12,22,0.88)';
    roundRect(ctx, 16, 12, VIEW.width - 32, HUD_H - 8, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,215,106,0.35)'; ctx.lineWidth = 1.4; ctx.stroke();

    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd76a';
    ctx.font = 'bold 25px Georgia, serif';
    ctx.fillText('The Lantern Labyrinth', 34, 34);
    ctx.fillStyle = '#c9d6f2';
    ctx.font = '16px Georgia, serif';
    ctx.fillText(`Labyrinth ${world.levelIndex + 1} of ${LEVELS.length} — ${world.spec.name}`, 34, 58);

    // Score, clock, hearts, shards, key: the counted run, always visible.
    stat(ctx, 470, 'SCORE', String(world.score), '#ffe9a8');
    const urgent = world.secondsLeft <= 20 && world.phase === PHASE.PLAYING;
    stat(ctx, 620, 'CANDLE-CLOCK', formatClock(world.secondsLeft), urgent ? '#ff8a7a' : '#ffe9a8');
    ctx.fillStyle = '#8fa3c4'; ctx.font = 'bold 12px Georgia, serif';
    ctx.fillText('HEARTS', 790, 26);
    for (let i = 0; i < RUN.hearts; i++) {
      heart(ctx, 806 + i * 34, 52, 13, i < world.hearts ? '#ff5d73' : 'rgba(120,130,150,0.35)');
    }
    ctx.fillStyle = '#8fa3c4';
    ctx.fillText('STAR SHARDS', 930, 26);
    for (let i = 0; i < RUN.shardsPerLevel; i++) {
      star(ctx, 950 + i * 36, 52, 14, 6.3, -Math.PI / 2);
      ctx.fillStyle = i < world.shardsHeld ? '#ffd76a' : 'rgba(120,130,150,0.35)';
      ctx.fill();
      ctx.strokeStyle = i < world.shardsHeld ? '#fff3c4' : 'rgba(160,175,200,0.4)';
      ctx.lineWidth = 1.2; ctx.stroke();
    }
    ctx.fillStyle = '#8fa3c4'; ctx.font = 'bold 12px Georgia, serif';
    ctx.fillText('BRASS KEY', 1070, 26);
    ctx.save();
    ctx.translate(1106, 52);
    ctx.strokeStyle = world.hasKey ? '#ffb84d' : 'rgba(120,130,150,0.4)';
    ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(-14, 0, 9, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-5, 0); ctx.lineTo(24, 0);
    ctx.moveTo(15, 0); ctx.lineTo(15, 9);
    ctx.moveTo(24, 0); ctx.lineTo(24, 11);
    ctx.stroke();
    ctx.restore();
    if (world.muted) {
      ctx.fillStyle = '#ff8a7a'; ctx.font = 'bold 14px Georgia, serif'; ctx.textAlign = 'right';
      ctx.fillText('MUTED (M)', VIEW.width - 34, 26);
    }
    ctx.restore();
  }

  drawPanel(world, theme) {
    const { ctx } = this;
    ctx.save();
    ctx.fillStyle = theme.panel;
    roundRect(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,215,106,0.30)'; ctx.lineWidth = 1.4; ctx.stroke();

    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd76a'; ctx.font = 'bold 17px Georgia, serif';
    ctx.fillText('Map — fills as you go', PANEL.x + 16, PANEL.y + 24);
    this.drawMinimap(world, theme);

    let y = PANEL.y + 246;
    ctx.textAlign = 'left';   // the minimap's EXIT label centres its text
    ctx.fillStyle = '#ffd76a'; ctx.font = 'bold 17px Georgia, serif';
    ctx.fillText('Quest', PANEL.x + 16, y); y += 26;
    const quest = [
      [`Star shards  ${world.shardsHeld}/${RUN.shardsPerLevel}`, world.shardsHeld >= RUN.shardsPerLevel],
      [`Brass key  ${world.hasKey ? 'held' : 'not yet'}`, world.hasKey],
      [`Open the EXIT gate`, world.gate.open],
      [`Gems found  ${world.totalGems}`, false],
      [`Explored  ${Math.round(world.exploredFraction() * 100)}%`, false],
    ];
    ctx.font = '16px Georgia, serif';
    for (const [text, done] of quest) {
      ctx.fillStyle = done ? '#8fe3b0' : '#dbe7ff';
      ctx.fillText(`${done ? '✓' : '·'}  ${text}`, PANEL.x + 16, y);
      y += 23;
    }

    y += 6;
    ctx.fillStyle = '#ffd76a'; ctx.font = 'bold 17px Georgia, serif';
    ctx.fillText('Lantern', PANEL.x + 16, y); y += 24;
    // Stamina (dash) bar.
    bar(ctx, PANEL.x + 16, y, PANEL.w - 32, 12, world.player.stamina / 100, '#5eeabe', 'Dash stamina (Shift)');
    y += 36;
    const flareReady = world.time >= world.flareReadyAt;
    const flareFrac = flareReady ? 1 : 1 - (world.flareReadyAt - world.time) / LANTERN.flareCooldown;
    bar(ctx, PANEL.x + 16, y, PANEL.w - 32, 12, flareFrac, '#ffd76a',
        flareReady ? 'Flare ready (Space)' : 'Flare gathering…');
    y += 36;
    ctx.fillStyle = '#dbe7ff'; ctx.font = '16px Georgia, serif';
    ctx.fillText(`Hints left (H):  ${world.hintsLeft}`, PANEL.x + 16, y); y += 23;
    ctx.fillText(`Best score:  ${Math.max(world.best, world.score)}`, PANEL.x + 16, y); y += 23;
    ctx.fillText(`Run time:  ${formatClock(world.runSeconds)}`, PANEL.x + 16, y); y += 30;

    ctx.fillStyle = '#8fa3c4'; ctx.font = '14.5px Georgia, serif';
    const controls = [
      'WASD / arrows — walk', 'Click a corridor — pathfind',
      'Shift — dash · Space — flare', 'H — hint · P — pause',
      'R — restart · M — mute',
    ];
    for (const line of controls) { ctx.fillText(line, PANEL.x + 16, y); y += 19; }
    ctx.restore();
  }

  drawMinimap(world, theme) {
    const { ctx } = this;
    const box = { x: PANEL.x + 16, y: PANEL.y + 42, w: PANEL.w - 32, h: 196 };
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    roundRect(ctx, box.x - 4, box.y - 4, box.w + 8, box.h + 8, 8); ctx.fill();
    const cell = Math.min(box.w / world.spec.cols, box.h / world.spec.rows);
    const ox = box.x + (box.w - cell * world.spec.cols) / 2;
    const oy = box.y + (box.h - cell * world.spec.rows) / 2;
    // Explored corridors in parchment, unexplored left as dark parchment.
    for (let y = 0; y < world.spec.rows; y++) {
      for (let x = 0; x < world.spec.cols; x++) {
        const seen = world.explored.has(cellIndex(world.spec.cols, x, y));
        ctx.fillStyle = seen ? '#e8d9ae' : 'rgba(90,100,125,0.28)';
        ctx.fillRect(ox + x * cell, oy + y * cell, cell - 0.6, cell - 0.6);
      }
    }
    // Walls of explored cells, so the map reads as a real maze plan.
    ctx.strokeStyle = 'rgba(58,42,5,0.85)';
    ctx.lineWidth = Math.max(1, cell * 0.16);
    ctx.beginPath();
    for (const index of world.explored) {
      const x = index % world.spec.cols, y = Math.floor(index / world.spec.cols);
      const c = world.maze.at(x, y);
      if (c.walls.N) { ctx.moveTo(ox + x * cell, oy + y * cell); ctx.lineTo(ox + (x + 1) * cell, oy + y * cell); }
      if (c.walls.W) { ctx.moveTo(ox + x * cell, oy + y * cell); ctx.lineTo(ox + x * cell, oy + (y + 1) * cell); }
      if (c.walls.S) { ctx.moveTo(ox + x * cell, oy + (y + 1) * cell); ctx.lineTo(ox + (x + 1) * cell, oy + (y + 1) * cell); }
      if (c.walls.E) { ctx.moveTo(ox + (x + 1) * cell, oy + y * cell); ctx.lineTo(ox + (x + 1) * cell, oy + (y + 1) * cell); }
    }
    ctx.stroke();
    const dot = (cx, cy, colour, r) => {
      ctx.fillStyle = colour;
      ctx.beginPath(); ctx.arc(ox + (cx + 0.5) * cell, oy + (cy + 0.5) * cell, r, 0, Math.PI * 2); ctx.fill();
    };
    // Only remembered objectives are marked; the gate glints once explored.
    for (const shard of world.shards) {
      if (!shard.taken && world.explored.has(cellIndex(world.spec.cols, shard.x, shard.y))) {
        dot(shard.x, shard.y, '#e8a812', Math.max(2.6, cell * 0.3));
      }
    }
    if (!world.key.taken && world.explored.has(cellIndex(world.spec.cols, world.key.x, world.key.y))) {
      dot(world.key.x, world.key.y, '#ff8c1a', Math.max(2.6, cell * 0.3));
    }
    if (world.explored.has(cellIndex(world.spec.cols, world.gate.x, world.gate.y))) {
      dot(world.gate.x, world.gate.y, '#2fae5f', Math.max(3.2, cell * 0.38));
      ctx.fillStyle = '#2fae5f'; ctx.font = `bold ${Math.max(9, cell * 0.9)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText('EXIT', ox + (world.gate.x + 0.5) * cell, oy + world.gate.y * cell - 4);
    }
    const pc = world.playerCell();
    dot(pc.x, pc.y, '#1d6fd1', Math.max(3.4, cell * 0.4));
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(ox + (pc.x + 0.5) * cell, oy + (pc.y + 0.5) * cell, Math.max(3.4, cell * 0.4), 0, Math.PI * 2);
    ctx.stroke();
  }

  drawTitle(world) {
    const { ctx } = this;
    ctx.save();
    // A translucent veil over the staged first maze, story card centred.
    ctx.fillStyle = 'rgba(5,8,16,0.40)';
    ctx.fillRect(0, HUD_H, VIEW.width, VIEW.height - HUD_H);
    const card = { x: 300, y: 150, w: 680, h: 520 };
    ctx.fillStyle = 'rgba(10,16,30,0.94)';
    roundRect(ctx, card.x, card.y, card.w, card.h, 20); ctx.fill();
    ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    star(ctx, VIEW.width / 2, card.y + 58, 26, 11, -Math.PI / 2);
    ctx.fillStyle = '#ffd76a'; ctx.fill();
    ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 54px Georgia, serif';
    ctx.fillText('The Lantern Labyrinth', VIEW.width / 2, card.y + 122);
    ctx.fillStyle = '#c9d6f2'; ctx.font = 'italic 19px Georgia, serif';
    ctx.fillText('Five labyrinths. One lantern. The stars are waiting to be gathered.', VIEW.width / 2, card.y + 164);
    ctx.font = '18.5px Georgia, serif'; ctx.fillStyle = '#e6eefc';
    const lines = [
      'In each maze, collect 3 star shards and the brass key,',
      'then open the EXIT gate before the candle-clock runs out.',
      'Wisps patrol the corridors — a touch costs a heart (you have 3).',
      'Your lantern reveals the map as you go; flare it, dash, or',
      'spend a hint when a wrong turn starts to feel expensive.',
    ];
    lines.forEach((line, i) => ctx.fillText(line, VIEW.width / 2, card.y + 214 + i * 30));
    ctx.font = '16.5px Georgia, serif'; ctx.fillStyle = '#9fb4d8';
    ctx.fillText('WASD / arrows walk · click a corridor to pathfind · Shift dash', VIEW.width / 2, card.y + 396);
    ctx.fillText('Space flare · H hint · P pause · R restart · M mute', VIEW.width / 2, card.y + 424);
    const pulse = 0.75 + 0.25 * Math.sin(world.time * 3.4);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffd76a'; ctx.font = 'bold 26px Georgia, serif';
    ctx.fillText('Press Enter or click to begin', VIEW.width / 2, card.y + 472);
    ctx.globalAlpha = 1;
    if (world.best > 0) {
      ctx.fillStyle = '#8fa3c4'; ctx.font = '16px Georgia, serif';
      ctx.fillText(`Best score so far: ${world.best}`, VIEW.width / 2, card.y + 502);
    }
    ctx.restore();
  }

  drawIntro(world) {
    const { ctx } = this;
    ctx.save();
    ctx.fillStyle = 'rgba(5,8,16,0.45)';
    ctx.fillRect(0, HUD_H, VIEW.width, VIEW.height - HUD_H);
    const card = { x: 340, y: 300, w: 600, h: 190 };
    ctx.fillStyle = 'rgba(10,16,30,0.93)';
    roundRect(ctx, card.x, card.y, card.w, card.h, 18); ctx.fill();
    ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8fa3c4'; ctx.font = 'bold 16px Georgia, serif';
    ctx.fillText(`LABYRINTH ${world.levelIndex + 1} OF ${LEVELS.length}  ·  ${world.spec.cols}×${world.spec.rows}  ·  ${formatClock(world.spec.seconds)} ON THE CLOCK`,
                 VIEW.width / 2, card.y + 38);
    ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold 42px Georgia, serif';
    ctx.fillText(world.spec.name, VIEW.width / 2, card.y + 88);
    ctx.fillStyle = '#c9d6f2'; ctx.font = 'italic 18px Georgia, serif';
    ctx.fillText(world.spec.story, VIEW.width / 2, card.y + 132);
    ctx.fillStyle = '#9fb4d8'; ctx.font = '15.5px Georgia, serif';
    ctx.fillText('3 shards + brass key → EXIT gate. Enter to start now.', VIEW.width / 2, card.y + 162);
    ctx.restore();
  }

  drawOverlay(world, title, subtitle) {
    const { ctx } = this;
    ctx.save();
    ctx.fillStyle = 'rgba(5,8,16,0.62)';
    ctx.fillRect(0, HUD_H, VIEW.width, VIEW.height - HUD_H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold 56px Georgia, serif';
    ctx.fillText(title, VIEW.width / 2, 380);
    ctx.fillStyle = '#c9d6f2'; ctx.font = '19px Georgia, serif';
    ctx.fillText(subtitle, VIEW.width / 2, 436);
    ctx.restore();
  }

  drawLevelClear(world) {
    const { ctx } = this;
    ctx.save();
    ctx.fillStyle = 'rgba(5,8,16,0.42)';
    ctx.fillRect(0, HUD_H, VIEW.width, VIEW.height - HUD_H);
    const card = { x: 370, y: 310, w: 540, h: 180 };
    ctx.fillStyle = 'rgba(10,16,30,0.94)';
    roundRect(ctx, card.x, card.y, card.w, card.h, 18); ctx.fill();
    ctx.strokeStyle = '#8fe3b0'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    star(ctx, VIEW.width / 2, card.y + 40, 20, 8.5, -Math.PI / 2);
    ctx.fillStyle = '#ffd76a'; ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold 38px Georgia, serif';
    ctx.fillText(`${world.spec.name} — cleared!`, VIEW.width / 2, card.y + 92);
    ctx.fillStyle = '#c9d6f2'; ctx.font = '18px Georgia, serif';
    ctx.fillText(`Time bonus +${world.clearBonus || 0} · Score ${world.score} · Hearts ${world.hearts}`,
                 VIEW.width / 2, card.y + 134);
    ctx.restore();
  }

  drawEnd(world, won) {
    const { ctx } = this;
    ctx.save();
    ctx.fillStyle = won ? 'rgba(10,14,6,0.55)' : 'rgba(16,6,8,0.62)';
    ctx.fillRect(0, HUD_H, VIEW.width, VIEW.height - HUD_H);
    const card = { x: 330, y: 210, w: 620, h: 400 };
    ctx.fillStyle = 'rgba(10,16,30,0.95)';
    roundRect(ctx, card.x, card.y, card.w, card.h, 20); ctx.fill();
    ctx.strokeStyle = won ? '#ffd76a' : '#ff8a7a'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    star(ctx, VIEW.width / 2, card.y + 54, 28, 12, -Math.PI / 2);
    ctx.fillStyle = won ? '#ffd76a' : 'rgba(150,160,180,0.6)'; ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold 48px Georgia, serif';
    ctx.fillText(won ? 'The sky is whole again!' : 'The lantern goes out…', VIEW.width / 2, card.y + 122);
    ctx.fillStyle = '#c9d6f2'; ctx.font = 'italic 18px Georgia, serif';
    ctx.fillText(won
      ? 'Every shard gathered, every gate opened. Dawn, at last.'
      : (world.endReason || 'The labyrinth keeps its secrets a little longer.'),
      VIEW.width / 2, card.y + 166);
    ctx.font = '21px Georgia, serif'; ctx.fillStyle = '#e6eefc';
    const rows = [
      `Final score:  ${world.score}`,
      `Labyrinths cleared:  ${won ? LEVELS.length : world.levelIndex} of ${LEVELS.length}`,
      `Star shards:  ${world.totalShards}   ·   Gems:  ${world.totalGems}`,
      `Run time:  ${formatClock(world.runSeconds)}   ·   Hearts left:  ${Math.max(0, world.hearts)}`,
      `Best score:  ${Math.max(world.best, world.score)}`,
    ];
    rows.forEach((row, i) => ctx.fillText(row, VIEW.width / 2, card.y + 214 + i * 32));
    const pulse = 0.75 + 0.25 * Math.sin(world.time * 3.4);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffd76a'; ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText('Press Enter or click to play again', VIEW.width / 2, card.y + 368);
    ctx.restore();
  }

  drawMessage(world) {
    if (!world.message || world.time > world.messageUntil) return;
    if (world.phase === PHASE.TITLE) return;
    const { ctx } = this;
    ctx.save();
    ctx.font = 'bold 19px Georgia, serif';
    const w = ctx.measureText(world.message).width + 36;
    const x = MAZE_BOX.x + (MAZE_BOX.w - w) / 2, y = VIEW.height - 52;
    ctx.fillStyle = 'rgba(8,12,22,0.9)';
    roundRect(ctx, x, y, w, 38, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(255,215,106,0.5)'; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(world.message, x + w / 2, y + 20);
    ctx.restore();
  }
}

// ---- small drawing helpers ------------------------------------------------
export function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function star(ctx, cx, cy, outer, inner, rotation) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer;
    const a = rotation + (i * Math.PI) / 5;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function heart(ctx, cx, cy, size, colour) {
  ctx.save();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(cx, cy + size * 0.85);
  ctx.bezierCurveTo(cx - size * 1.25, cy + size * 0.1, cx - size * 0.72, cy - size * 0.95, cx, cy - size * 0.32);
  ctx.bezierCurveTo(cx + size * 0.72, cy - size * 0.95, cx + size * 1.25, cy + size * 0.1, cx, cy + size * 0.85);
  ctx.fill();
  ctx.restore();
}

function glow(ctx, x, y, radius, colour) {
  const grad = ctx.createRadialGradient(x, y, 1, x, y, radius);
  grad.addColorStop(0, colour);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
}

function stat(ctx, x, label, value, colour) {
  ctx.fillStyle = '#8fa3c4'; ctx.font = 'bold 12px Georgia, serif';
  ctx.fillText(label, x, 26);
  ctx.fillStyle = colour; ctx.font = 'bold 27px Georgia, serif';
  ctx.fillText(value, x, 54);
}

function bar(ctx, x, y, w, h, fraction, colour, label) {
  ctx.fillStyle = '#8fa3c4'; ctx.font = '14px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 9);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  roundRect(ctx, x, y, w, h, 6); ctx.fill();
  ctx.fillStyle = colour;
  const filled = Math.max(0, Math.min(1, fraction)) * w;
  if (filled > 4) { roundRect(ctx, x, y, filled, h, 6); ctx.fill(); }
}

function nearCell(world, cell, cells) {
  return Math.hypot(cell.x + 0.5 - world.player.x, cell.y + 0.5 - world.player.y) < cells;
}
