// main.ts — hand-in program for The Lantern Labyrinth (make.fun maze game).
// Copies game/ and screenshots/ beside this file into the output directory
// (MAKEFUN_OUTPUT_DIR outside the grader, /output inside it) and writes
// dossier.json with buildDossier from the kit's vendor/makefun-game.ts.
// Node 22 standard library only; deterministic: same input, same bytes.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Fail fast with a readable message instead of a stack trace deep inside
// the dossier builder: the hand-in needs game/index.html and 3-4 shots.
function preflight() {
  const problems = [];
  if (!existsSync(join(here, 'game', 'index.html'))) {
    problems.push('game/index.html is missing');
  }
  const shotsDir = join(here, 'screenshots');
  const shots = existsSync(shotsDir)
    ? readdirSync(shotsDir).filter((name) => /\.(png|jpe?g)$/i.test(name))
    : [];
  if (shots.length < 3 || shots.length > 4) {
    problems.push(`screenshots/ holds ${shots.length} images, needs 3 or 4`);
  }
  for (const shot of shots) {
    const bytes = statSync(join(shotsDir, shot)).size;
    if (bytes > 262144) problems.push(`screenshots/${shot} is ${bytes} bytes, over the 256 KiB cap`);
  }
  if (problems.length) {
    console.error(`hand-in pre-flight failed:\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
  return shots.sort();
}

const shotNames = preflight();
mkdirSync(outputDir, { recursive: true });
cpSync(join(here, 'game'), join(outputDir, 'game'), { recursive: true });
cpSync(join(here, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });

const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);

// A short summary so a human (or a log reader) can sanity-check the hand-in.
function countFiles(dir) {
  let files = 0, bytes = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { const sub = countFiles(path); files += sub.files; bytes += sub.bytes; }
    else { files++; bytes += statSync(path).size; }
  }
  return { files, bytes };
}
const gameStats = countFiles(join(outputDir, 'game'));
console.log(`The Lantern Labyrinth hand-in -> ${outputDir}`);
console.log(`  game/        ${gameStats.files} files, ${gameStats.bytes} bytes`);
console.log(`  screenshots/ ${shotNames.join(', ')}`);
console.log(`  dossier.json ${dossier.length} bytes`);
