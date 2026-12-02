import test from 'node:test';
import assert from 'node:assert/strict';
import { previewOf } from './tycho-preview.mjs';

test('previewOf returns the page with its viewer set to a slide, autoplay, and noexport', () => {
  const html = '<!doctype html><html><head></head><body><tycho-viewer></tycho-viewer><script>1</script></body></html>';
  assert.equal(
    previewOf(html),
    '<!doctype html><html><head></head><body><tycho-viewer minimal="slide" autoplay noexport></tycho-viewer><script>1</script></body></html>',
  );
});

test('an attribute already set on a viewer is kept', () => {
  assert.equal(
    previewOf('<tycho-viewer minimal="panels" theme="dark" autoplay>'),
    '<tycho-viewer minimal="panels" theme="dark" autoplay noexport>',
  );
  assert.equal(previewOf('<tycho-viewer\n  noexport autoplay minimal=slide>'), '<tycho-viewer\n  noexport autoplay minimal=slide>');
});

test('a mention of the tag inside a script is ignored', () => {
  const script = '<script>const doc = "one <tycho-viewer> per page";</script>';
  assert.equal(previewOf(`${script}<tycho-viewer>`), `${script}<tycho-viewer minimal="slide" autoplay noexport>`);
});

test('previewOf returns null for a page whose viewer is made in a script', () => {
  assert.equal(previewOf('<body><script type="module">document.body.append(document.createElement("tycho-viewer")); // <tycho-viewer></script></body>'), null);
});
