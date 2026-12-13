// main.js — boot and the frame loop. Wires input, world, renderer and
// sound together; converts mouse clicks from canvas pixels to maze cells
// so the world only ever thinks in cells. ?seed=N fixes the whole run;
// ?shot=title|play|gate|win stages a deterministic screenshot scene.

import { World, PHASE } from './world.js';
import { Renderer, mazeLayout } from './render.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { applyShotPreset } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number(params.get('seed'));
const seed = Number.isFinite(seedParam) && params.has('seed')
  ? seedParam >>> 0
  : (shot ? 20261212 : (Math.random() * 0xffffffff) >>> 0);

const canvas = document.getElementById('game');
const sound = new SoundBank();
const world = new World(seed, sound);
const renderer = new Renderer(canvas);
const input = new Input(canvas);

// Browsers require a gesture before audio; the first key or click unlocks
// the pad and effects. Screenshot presets never gesture, so they stay mute.
input.onFirstGesture = () => { if (!shot) sound.ensure(); };

if (shot) applyShotPreset(world, shot);

// Translate queued pixel clicks into maze cells before the world sees them.
function convertClicks() {
  if (!input.clicks.length) return;
  const layout = renderer.layout || mazeLayout(world.spec);
  input.clicks = input.clicks.map((click) => {
    if (world.phase !== PHASE.PLAYING) return click;
    const cellX = Math.floor((click.x - layout.x) / layout.cell);
    const cellY = Math.floor((click.y - layout.y) / layout.cell);
    return { ...click, cellX, cellY };
  });
}

let lastTimestamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastTimestamp) / 1000));
  lastTimestamp = now;
  convertClicks();
  world.update(dt, input);
  renderer.draw(world);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handle for playtests and curious players in the console.
window.maze = {
  world, renderer, input, sound, seed,
  layout: () => renderer.layout || mazeLayout(world.spec),
  version: 'lantern-labyrinth-1.0',
};
