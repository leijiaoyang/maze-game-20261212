// maze.js — labyrinth generation and pathfinding.
// A maze is a grid of cells; each cell knows which of its four walls stand.
// Generation: an iterative recursive-backtracker carves a perfect maze, then
// a handful of extra walls are knocked through so routes can loop — a wrong
// turn costs time, but a wisp behind you is never a certain dead end.

export const DIRS = [
  { name: 'N', dx: 0, dy: -1, opposite: 'S' },
  { name: 'E', dx: 1, dy: 0, opposite: 'W' },
  { name: 'S', dx: 0, dy: 1, opposite: 'N' },
  { name: 'W', dx: -1, dy: 0, opposite: 'E' },
];

export function cellIndex(cols, x, y) { return y * cols + x; }
export function inBounds(cols, rows, x, y) { return x >= 0 && y >= 0 && x < cols && y < rows; }

export function generateMaze(cols, rows, loops, rng) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: { N: true, E: true, S: true, W: true }, visited: false });
    }
  }
  const at = (x, y) => cells[cellIndex(cols, x, y)];

  // Recursive backtracker, written iteratively with an explicit stack.
  const stack = [at(0, 0)];
  at(0, 0).visited = true;
  while (stack.length) {
    const current = stack[stack.length - 1];
    const options = DIRS.filter((d) => {
      const nx = current.x + d.dx, ny = current.y + d.dy;
      return inBounds(cols, rows, nx, ny) && !at(nx, ny).visited;
    });
    if (!options.length) { stack.pop(); continue; }
    const dir = rng.pick(options);
    const next = at(current.x + dir.dx, current.y + dir.dy);
    current.walls[dir.name] = false;
    next.walls[dir.opposite] = false;
    next.visited = true;
    stack.push(next);
  }

  // Knock through a few interior walls to create loops and shortcuts.
  let knocked = 0, guard = loops * 40;
  while (knocked < loops && guard-- > 0) {
    const cell = rng.pick(cells);
    const dir = rng.pick(DIRS);
    const nx = cell.x + dir.dx, ny = cell.y + dir.dy;
    if (!inBounds(cols, rows, nx, ny) || !cell.walls[dir.name]) continue;
    cell.walls[dir.name] = false;
    at(nx, ny).walls[dir.opposite] = false;
    knocked++;
  }

  for (const cell of cells) delete cell.visited;
  return { cols, rows, cells, at };
}

// Open neighbours of a cell, in N/E/S/W order.
export function openNeighbours(maze, x, y) {
  const cell = maze.at(x, y);
  const out = [];
  for (const d of DIRS) {
    if (cell.walls[d.name]) continue;
    const nx = x + d.dx, ny = y + d.dy;
    if (inBounds(maze.cols, maze.rows, nx, ny)) out.push({ x: nx, y: ny });
  }
  return out;
}

// Breadth-first distances from one cell to everywhere (Infinity = walled off,
// which never happens in a carved maze but keeps callers honest).
export function bfsDistances(maze, sx, sy) {
  const dist = new Array(maze.cols * maze.rows).fill(Infinity);
  const queue = [{ x: sx, y: sy }];
  dist[cellIndex(maze.cols, sx, sy)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    const d = dist[cellIndex(maze.cols, x, y)];
    for (const n of openNeighbours(maze, x, y)) {
      const i = cellIndex(maze.cols, n.x, n.y);
      if (dist[i] === Infinity) { dist[i] = d + 1; queue.push(n); }
    }
  }
  return dist;
}

// A* search between two cells. Returns the path including both ends, or
// null. Used for click-to-move, hint trails and wisp patrols alike.
export function findPath(maze, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [{ x: sx, y: sy }];
  const cols = maze.cols;
  const key = (x, y) => cellIndex(cols, x, y);
  const cameFrom = new Map();
  const gScore = new Map([[key(sx, sy), 0]]);
  const heuristic = (x, y) => Math.abs(x - tx) + Math.abs(y - ty);
  // Small binary heap keyed by f-score; mazes here are at most 27x19.
  const heap = [{ x: sx, y: sy, f: heuristic(sx, sy) }];
  const push = (node) => {
    heap.push(node);
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent].f <= heap[i].f) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let smallest = i;
        if (l < heap.length && heap[l].f < heap[smallest].f) smallest = l;
        if (r < heap.length && heap[r].f < heap[smallest].f) smallest = r;
        if (smallest === i) break;
        [heap[smallest], heap[i]] = [heap[i], heap[smallest]];
        i = smallest;
      }
    }
    return top;
  };
  const closed = new Set();
  while (heap.length) {
    const current = pop();
    const ck = key(current.x, current.y);
    if (closed.has(ck)) continue;
    closed.add(ck);
    if (current.x === tx && current.y === ty) {
      const path = [{ x: tx, y: ty }];
      let k = ck;
      while (cameFrom.has(k)) {
        k = cameFrom.get(k);
        path.push({ x: k % cols, y: Math.floor(k / cols) });
      }
      return path.reverse();
    }
    const g = gScore.get(ck);
    for (const n of openNeighbours(maze, current.x, current.y)) {
      const nk = key(n.x, n.y);
      if (g + 1 < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, g + 1);
        cameFrom.set(nk, ck);
        push({ x: n.x, y: n.y, f: g + 1 + heuristic(n.x, n.y) });
      }
    }
  }
  return null;
}

// Dead ends (exactly one open side) — prime hiding places for shards.
export function deadEnds(maze) {
  return maze.cells.filter((c) => openNeighbours(maze, c.x, c.y).length === 1);
}

// The farthest cell from a start by corridor distance: where the gate goes.
export function farthestCell(maze, sx, sy, exclude = new Set()) {
  const dist = bfsDistances(maze, sx, sy);
  let best = null, bestD = -1;
  for (const cell of maze.cells) {
    const d = dist[cellIndex(maze.cols, cell.x, cell.y)];
    if (d > bestD && !exclude.has(cellIndex(maze.cols, cell.x, cell.y))) {
      bestD = d; best = { x: cell.x, y: cell.y, dist: d };
    }
  }
  return best;
}
