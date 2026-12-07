import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const product = /\.(astro|ts|mjs|js|css)$/;
const notice = /\b(MIT|ISC|Apache 2\.0|CC0|BSD|MPL)\b|@ts-(check|expect-error|nocheck)|eslint-disable/;

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return ['assets', 'content'].includes(entry.name) && dir === src ? [] : walk(path);
    return product.test(entry.name) && !entry.name.includes('.test.') ? [path] : [];
  });
}

const regexBefore = /[(,=:[!&|?{};+\-*%<>~^]$|^$|\b(return|typeof|case|in|of|delete|void|throw|new|yield|await)$/;

function scriptComments(text, css = false) {
  const found = [];
  let i = 0;
  let line = 1;
  const braces = [];
  let last = '';
  const advance = (n) => {
    for (let k = 0; k < n; k++) if (text[i + k] === '\n') line++;
    i += n;
  };
  while (i < text.length) {
    const c = text[i];
    const pair = text.slice(i, i + 2);
    if (pair === '/*' || (!css && pair === '//')) {
      const end = pair === '/*' ? text.indexOf('*/', i + 2) : text.indexOf('\n', i);
      const stop = end === -1 ? text.length : pair === '/*' ? end + 2 : end;
      found.push({ line, text: text.slice(i, stop) });
      advance(stop - i);
      continue;
    }
    if (c === '"' || c === "'" || (!css && c === '`')) {
      advance(1);
      while (i < text.length && text[i] !== c) {
        if (text[i] === '\\') advance(1);
        else if (c === '`' && text.slice(i, i + 2) === '${') {
          braces.push('`');
          advance(2);
          break;
        }
        advance(1);
      }
      if (text[i] === c) advance(1);
      last = 'a';
      continue;
    }
    if (!css && c === '/' && regexBefore.test(last.trimEnd().slice(-8).trim())) {
      advance(1);
      let klass = false;
      while (i < text.length && text[i] !== '\n' && (klass || text[i] !== '/')) {
        if (text[i] === '\\') advance(1);
        else if (text[i] === '[') klass = true;
        else if (text[i] === ']') klass = false;
        advance(1);
      }
      advance(1);
      last = 'a';
      continue;
    }
    if (!css && c === '{') braces.push('{');
    if (!css && c === '}' && braces.pop() === '`') {
      advance(1);
      while (i < text.length && text[i] !== '`') {
        if (text[i] === '\\') advance(1);
        else if (text.slice(i, i + 2) === '${') {
          braces.push('`');
          advance(1);
          break;
        }
        advance(1);
      }
      advance(1);
      last = 'a';
      continue;
    }
    if (!/\s/.test(c)) last = (last + c).slice(-16);
    else if (c === '\n' || c === ' ') last = (last + ' ').slice(-16);
    advance(1);
  }
  return found;
}

const offset = (text, index) => text.slice(0, index).split('\n').length - 1;

function astroComments(text) {
  const found = [];
  const shift = (items, base) => items.map((item) => ({ ...item, line: item.line + base }));
  const front = text.match(/^---\n([\s\S]*?)\n---/);
  let template = text;
  if (front) {
    found.push(...shift(scriptComments(front[1]), 1));
    template = ' '.repeat(front[0].length) + text.slice(front[0].length);
  }
  for (const [tag, css] of [['script', false], ['style', true]]) {
    const block = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'g');
    template = template.replace(block, (whole, body, index) => {
      const start = index + whole.indexOf(body);
      found.push(...shift(scriptComments(body, css), offset(text, start)));
      return whole.replace(/[^\n]/g, ' ');
    });
  }
  for (const match of template.matchAll(/<!--[\s\S]*?-->|\{\s*\/\*[\s\S]*?\*\/\s*\}|^\s*\/\/.*$/gm)) {
    found.push({ line: offset(text, match.index) + 1, text: match[0].trim() });
  }
  return found;
}

function comments(path, text) {
  if (path.endsWith('.astro')) return astroComments(text);
  return scriptComments(text, path.endsWith('.css'));
}

function imports(text) {
  return [...text.matchAll(/^\s*import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/gm)].map((match) => match[1]);
}

const files = walk(src).map((path) => ({ path, name: relative(root, path), text: readFileSync(path, 'utf8') }));

test('the scanner finds comments and skips strings, regexes, and urls', () => {
  const sample = [
    "const url = 'https://a.b/c'; // one",
    'const re = /\\/\\/[^/]*/g;',
    'const t = `a ${b /* two */} // not a comment`;',
    '/* three */',
  ].join('\n');
  assert.deepEqual(
    scriptComments(sample).map((item) => item.line),
    [1, 3, 4],
  );
  const astro = '---\n// four\nconst a = 1;\n---\n<p>http://x</p>\n<!-- five -->\n{/* six */}\n<style>\n  a { b: c; } /* seven */\n</style>\n<script>\n  run(); // eight\n</script>\n';
  assert.deepEqual(
    astroComments(astro).map((item) => item.line).sort((a, b) => a - b),
    [2, 6, 7, 9, 12],
  );
});

test('product source under src/ has no comments apart from license notices and directives', () => {
  const offenders = files.flatMap(({ path, name, text }) =>
    comments(path, text)
      .filter((item) => !notice.test(item.text))
      .map((item) => `${name}:${item.line} ${item.text.split('\n')[0].slice(0, 80)}`),
  );
  assert.deepEqual(offenders, []);
});

const layers = {
  lib: ['lib'],
  data: ['data'],
  components: ['lib', 'data', 'assets', 'styles', 'components', 'content'],
  layouts: ['lib', 'data', 'assets', 'styles', 'components'],
  pages: ['lib', 'data', 'assets', 'styles', 'components', 'layouts', 'content'],
};

test('each layer of src/ imports only from the layers below it', () => {
  const offenders = [];
  for (const { path, name, text } of files) {
    const layer = relative(src, path).split(sep)[0];
    const allowed = layers[layer];
    if (!allowed) continue;
    for (const spec of imports(text)) {
      if (!spec.startsWith('.')) continue;
      const target = relative(src, resolve(dirname(path), spec)).split(sep)[0];
      if (!allowed.includes(target)) offenders.push(`${name} imports ${spec}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test('no setInterval, and every setTimeout keeps its handle or resolves a promise', () => {
  const offenders = [];
  for (const { name, text } of files) {
    for (const match of text.matchAll(/\bsetInterval\s*\(/g)) offenders.push(`${name}:${offset(text, match.index) + 1} setInterval`);
    for (const match of text.matchAll(/(.{0,24})\bsetTimeout\s*\(\s*(\w*)/g)) {
      const kept = /(=|return)\s*(\w+\.)?$/.test(match[1]);
      const resolves = match[2] === 'resolve';
      const declared = /['"|]\s*$/.test(match[1]);
      if (!kept && !resolves && !declared) offenders.push(`${name}:${offset(text, match.index) + 1} setTimeout`);
    }
  }
  assert.deepEqual(offenders, []);
});

test('src/lib reaches timers and frames through the window it is given, so that its tests can drive them', () => {
  const offenders = files
    .filter(({ name }) => name.startsWith(`src${sep}lib${sep}`))
    .flatMap(({ name, text }) =>
      [...text.matchAll(/(?<![.\w'])(setTimeout|clearTimeout|requestAnimationFrame|cancelAnimationFrame)\s*\(/g)].map(
        (match) => `${name}:${offset(text, match.index) + 1} ${match[1]}`,
      ),
    );
  assert.deepEqual(offenders, []);
});
