import test from 'node:test';
import assert from 'node:assert/strict';
import { isTalkOf, pagesUrl, parseTalkHead } from './talk-meta.mjs';

test('parseTalkHead reads the title, the date, and the venue', () => {
  const html = `<!doctype html><html><head>
<meta charset="utf-8">
<title>Tracking bifurcations
  of periodic-orbit families</title>
<meta name="talk-date" content="2026-11-09">
<meta content="Beeson group meeting, Princeton &amp; friends" name="talk-venue">
</head><body><meta name="talk-date" content="1999-01-01"></body></html>`;
  assert.deepEqual(parseTalkHead(html), {
    title: 'Tracking bifurcations of periodic-orbit families',
    date: '2026-11-09',
    venue: 'Beeson group meeting, Princeton & friends',
  });
});

test('parseTalkHead gives null for a missing or malformed field', () => {
  assert.deepEqual(parseTalkHead('<head><meta name="talk-date" content="9 Nov 2026"></head>'), {
    title: null,
    date: null,
    venue: null,
  });
});

test('pagesUrl gives the Pages site of the repository, whatever its homepage field says', () => {
  const repo = { name: 'talk-normal-forms', owner: { login: 'beeson-group' }, homepage: 'https://claudiovestini.com/talk-normal-forms/' };
  assert.equal(pagesUrl(repo), 'https://beeson-group.github.io/talk-normal-forms/');
});

test('isTalkOf keeps a talk of the user, or one of an organization of which the user made most commits', () => {
  const own = { owner: { login: 'ClouD-161803' } };
  const org = { owner: { login: 'beeson-group' } };
  assert.equal(isTalkOf('ClouD-161803', own, []), true);
  assert.equal(isTalkOf('ClouD-161803', org, [{ login: 'ClouD-161803' }, { login: 'Jannikst162750' }]), true);
  assert.equal(isTalkOf('ClouD-161803', org, [{ login: 'rynebeeson' }, { login: 'ClouD-161803' }]), false);
  assert.equal(isTalkOf('ClouD-161803', org, []), false);
});
