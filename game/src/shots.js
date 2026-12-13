// shots.js — deterministic screenshot presets (?shot=title|play|gate|win).
// Each preset stages a scene by playing the game's own rules: the bearer
// walks real A* routes cell by cell, pickups are collected through
// checkPickups, the gate opens through checkGate, and victory comes from
// finishRun. Nothing is composited; the renderer draws the live state.

import { PHASE } from './world.js';
import { findPath } from './maze.js';

// Walk the bearer along a corridor path, revealing the map and collecting
// whatever the route passes, exactly as manual play would.
function walkRoute(world, path, stopShort = 0) {
  if (!path) return;
  const steps = stopShort ? path.slice(0, Math.max(1, path.length - stopShort)) : path;
  for (const cell of steps) {
    world.player.x = cell.x + 0.5;
    world.player.y = cell.y + 0.5;
    world.time += 0.32;
    world.runSeconds += 0.32;
    world.secondsLeft = Math.max(20, world.secondsLeft - 0.32);
    world.revealAroundPlayer();
    world.checkPickups();
  }
}

function walkTo(world, target, stopShort = 0) {
  const pc = world.playerCell();
  walkRoute(world, findPath(world.maze, pc.x, pc.y, target.x, target.y), stopShort);
}

function beginPlaying(world, levelIndex) {
  world.startRun();
  if (levelIndex > 0) world.loadLevel(levelIndex);
  world.phase = PHASE.PLAYING;
  // Screenshot staging must not be interrupted by a wisp catch mid-frame.
  world.player.invulnerableUntil = world.time + 9999;
}

export function applyShotPreset(world, name) {
  if (name === 'title') {
    world.phase = PHASE.TITLE;
    return true;
  }
  if (name === 'play') {
    // Mid-run in the Stone Crypt: one shard gathered, hint trail lit,
    // lantern flared, a wisp drifting at the edge of the light.
    beginPlaying(world, 1);
    // Totals from the cleared Hedge Garden; this level's pickups add on top.
    world.score = 1150; world.totalGems = 9; world.totalShards = 3;
    const firstShard = world.shards[0];
    walkTo(world, firstShard);
    const secondShard = world.shards.find((s) => !s.taken) || world.key;
    const pc = world.playerCell();
    const route = findPath(world.maze, pc.x, pc.y, secondShard.x, secondShard.y);
    // Stop part-way so the fog and the half-filled map still show.
    walkRoute(world, route, Math.ceil(route.length * 0.55));
    world.tryHint();
    world.tryFlare();
    world.say('A wisp has your scent!', 999);
    if (world.wisps.length) {
      const pc = world.playerCell();
      const spot = findPath(world.maze, pc.x, pc.y, world.gate.x, world.gate.y);
      const cell = spot[Math.min(4, spot.length - 1)];
      world.wisps[0].x = cell.x + 0.5;
      world.wisps[0].y = cell.y + 0.5;
      world.wisps[0].hunting = true;
      world.wisps[0].path = [];
    }
    return true;
  }
  if (name === 'gate') {
    // Ember Cavern, quest complete: every shard and the key gathered by
    // walking to them, bearer standing before the ready, golden gate.
    beginPlaying(world, 2);
    world.score = 1480; world.totalGems = 11; world.totalShards = 6;
    for (const shard of world.shards) walkTo(world, shard);
    walkTo(world, world.key);
    walkTo(world, world.gate, 2);
    world.tryFlare();
    world.say('The brass key turns… the gate is ready!', 999);
    return true;
  }
  if (name === 'win') {
    // The Star Observatory after the final gate: run totals on the
    // victory card over the explored last labyrinth.
    beginPlaying(world, 4);
    // Four labyrinths already cleared: 12 shards banked, the last 3 here.
    world.score = 4980; world.totalGems = 38; world.totalShards = 12;
    world.hearts = 2; world.runSeconds = 612;
    for (const shard of world.shards) walkTo(world, shard);
    walkTo(world, world.key);
    walkTo(world, world.gate);
    world.checkGate();            // opens the gate, banks the bonuses
    world.finishRun(true);        // victory card with the real totals
    return true;
  }
  return false;
}
