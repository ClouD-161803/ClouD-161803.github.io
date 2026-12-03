// run with `node --test`. the window and the canvas are stand-ins whose timers and frames the test
// runs by hand, and the context counts the segments drawn and how often the drawing was started over
import test from 'node:test';
import assert from 'node:assert/strict';
import { traceOrbits } from './orbits.ts';

// a phone's viewport in portrait, with the browser's toolbar hiding the bottom 80 px of the canvas
const WIDTH = 390;
const HEIGHT = 744;
const TOOLBAR = 80;
const SCENES = 19;

function fakes(width = WIDTH, height = HEIGHT) {
  const ctx = {
    starts: 0,
    segments: 0,
    lineWidth: 0,
    strokeStyle: '',
    setTransform() {},
    beginPath() {},
    moveTo() {},
    lineTo() {
      this.segments += 1;
    },
    stroke() {},
    clearRect() {
      this.starts += 1;
    },
  };
  const canvas = { clientWidth: width, clientHeight: height, width: 0, height: 0, getContext: () => ctx };
  const listeners = [];
  let pending = null;
  let frames = [];
  const win = {
    innerWidth: width,
    innerHeight: height - TOOLBAR,
    devicePixelRatio: 2,
    addEventListener: (type, fn) => listeners.push([type, fn]),
    setTimeout: (fn) => {
      pending = fn;
      return 1;
    },
    clearTimeout: () => {
      pending = null;
    },
    requestAnimationFrame: (fn) => {
      frames.push(fn);
      return frames.length;
    },
    cancelAnimationFrame() {
      frames = [];
    },
    // fires the resize listeners and runs the debounced callback they left
    resize() {
      for (const [type, fn] of listeners) if (type === 'resize') fn();
      pending?.();
      pending = null;
    },
    // runs the queued frames at 60 Hz until none is requested, and returns their count
    run() {
      let now = 0, count = 0;
      while (frames.length && count < 10000) {
        const due = frames;
        frames = [];
        now += 1000 / 60;
        win.frame = count;
        for (const fn of due) fn(now);
        count += 1;
      }
      return count;
    },
    frame: 0,
  };
  return { ctx, canvas, win };
}

// a mulberry32 generator, which makes a visit reproducible
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// on a phone, scrolling hides the browser's toolbar, which changes innerHeight and fires resize while
// the canvas keeps its box, since it is sized in lvh
test('traceOrbits does not start over when the toolbar of a phone hides', () => {
  const { ctx, canvas, win } = fakes();
  traceOrbits(canvas, win);
  assert.equal(ctx.starts, 1);
  win.innerHeight = HEIGHT;
  win.resize();
  assert.equal(ctx.starts, 1);
});

test('traceOrbits starts over when the canvas changes size', () => {
  const { ctx, canvas, win } = fakes();
  traceOrbits(canvas, win);
  canvas.clientWidth = 800;
  win.innerWidth = 800;
  win.resize();
  assert.equal(ctx.starts, 2);
});

// a scene that goes silent before its first chord on the canvas leaves the page without a backdrop,
// as the whorl did while its spacecraft spiralled inside the radius from which it is drawn, and the
// flyby fan while its spacecraft flew in from beyond the window
test('every scene draws its first segment on the canvas within half a second', () => {
  const random = Math.random, late = [];
  try {
    for (let scene = 0; scene < SCENES; scene++) {
      for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
        const draw = seeded(seed * 7919);
        let first = true;
        Math.random = () => {
          if (first) {
            first = false;
            return (scene + 0.5) / SCENES;
          }
          return draw();
        };
        const { ctx, canvas, win } = fakes(1440, 900);
        const lineTo = ctx.lineTo.bind(ctx);
        let at = -1;
        ctx.lineTo = (x, y) => {
          if (at < 0 && x >= 0 && x <= 1440 && y >= 0 && y <= 900) at = win.frame;
          lineTo(x, y);
        };
        traceOrbits(canvas, win);
        win.run();
        if (at < 0 || at > 30) late.push(`${scene}/${seed}: ${at}`);
      }
    }
  } finally {
    Math.random = random;
  }
  assert.deepEqual(late, [], 'scenes and seeds with the frame of their first chord on the canvas');
});

// the first random draw picks the scene, which pins each one in turn, and the rest of the visit comes
// from a seeded generator. a scene ends by itself after about twenty-four seconds of frames, and keeps
// within the budget of segments that the page draws once
test('every scene is traced in about twenty-four seconds within the segment budget', () => {
  const random = Math.random;
  try {
    for (let scene = 0; scene < SCENES; scene++) {
      for (const seed of [1, 2, 3]) {
        const draw = seeded(seed * 7919);
        let first = true;
        Math.random = () => {
          if (first) {
            first = false;
            return (scene + 0.5) / SCENES;
          }
          return draw();
        };
        const { ctx, canvas, win } = fakes(1440, 900);
        traceOrbits(canvas, win);
        const frames = win.run();
        assert.ok(ctx.segments >= 2000 && ctx.segments <= 15000, `scene ${scene} seed ${seed} drew ${ctx.segments} segments`);
        assert.ok(frames >= 1400 && frames <= 1480, `scene ${scene} seed ${seed} took ${frames} frames`);
      }
    }
  } finally {
    Math.random = random;
  }
});

// every scene is drawn in both the top and the bottom third of a phone's screen, since a single copy
// in a bottom corner left the top of the page blank
test('every scene reaches the top and the bottom of a phone', () => {
  const random = Math.random, short = [];
  try {
    for (let scene = 0; scene < SCENES; scene++) {
      for (const seed of [1, 2, 3]) {
        const draw = seeded(seed * 7919);
        let first = true;
        Math.random = () => {
          if (first) {
            first = false;
            return (scene + 0.5) / SCENES;
          }
          return draw();
        };
        const { ctx, canvas, win } = fakes(390, 844);
        let top = false, bottom = false;
        ctx.lineTo = function (x, y) {
          this.segments += 1;
          if (x >= 0 && x <= 390 && y >= 0 && y < 844 / 3) top = true;
          if (x >= 0 && x <= 390 && y > (2 * 844) / 3 && y <= 844) bottom = true;
        };
        traceOrbits(canvas, win);
        win.run();
        if (!(top && bottom)) short.push(`${scene}/${seed}`);
      }
    }
  } finally {
    Math.random = random;
  }
  assert.deepEqual(short, [], 'scenes and seeds that leave the top or the bottom of a phone blank');
});

// a scene that strokes only a small orbit for its first seconds, while its manifold strands are still
// within the orbit, reads as a page without a backdrop. every scene lays at least 3 percent of the
// length of its strokes on the canvas of a desktop and of a phone within two seconds
test('every scene lays a share of its strokes on the canvas within two seconds', () => {
  const random = Math.random, sparse = [];
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      for (let scene = 0; scene < SCENES; scene++) {
        for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
          const draw = seeded(seed * 7919);
          let first = true;
          Math.random = () => {
            if (first) {
              first = false;
              return (scene + 0.5) / SCENES;
            }
            return draw();
          };
          const { ctx, canvas, win } = fakes(width, height);
          let early = 0, total = 0, px = 0, py = 0;
          ctx.moveTo = (x, y) => {
            px = x;
            py = y;
          };
          ctx.lineTo = (x, y) => {
            const length = x >= 0 && x <= width && y >= 0 && y <= height ? Math.hypot(x - px, y - py) : 0;
            total += length;
            if (win.frame <= 120) early += length;
            px = x;
            py = y;
          };
          traceOrbits(canvas, win);
          win.run();
          if (early < 0.03 * total) sparse.push(`${width} ${scene}/${seed}: ${((100 * early) / total).toFixed(1)}%`);
        }
      }
    }
  } finally {
    Math.random = random;
  }
  assert.deepEqual(sparse, [], 'scenes and seeds with their share of strokes on the canvas within two seconds');
});
