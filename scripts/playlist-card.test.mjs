import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEmbed } from './playlist-card.mjs';

const page = (entity) =>
  `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { state: { data: { entity } } } } })}</script></html>`;

const entity = {
  subtitle: 'cldvst',
  coverArt: { sources: [{ url: 'https://image-cdn-fa.spotifycdn.com/image/cover300' }] },
  trackList: [
    { title: 'The New Workout Plan', subtitle: 'Kanye West', duration: 322800, isExplicit: true },
    { title: 'Nine', subtitle: 'Someone', duration: 9000, isExplicit: false },
    { title: 'Three', subtitle: 'A', duration: 1000, isExplicit: false },
    { title: 'Four', subtitle: 'B', duration: 1000, isExplicit: false },
    { title: 'Five', subtitle: 'C', duration: 1000, isExplicit: false },
  ],
};

test('parseEmbed reads the cover, the owner and the first four tracks of the embed page', () => {
  const card = parseEmbed(page(entity));
  assert.equal(card.cover, 'https://image-cdn-fa.spotifycdn.com/image/cover300');
  assert.equal(card.owner, 'cldvst');
  assert.equal(card.tracks.length, 4);
  assert.deepEqual(card.tracks[0], { title: 'The New Workout Plan', artist: 'Kanye West', duration: '05:22', explicit: true });
  assert.equal(card.tracks[1].duration, '00:09');
});

test('parseEmbed throws on a page without the data', () => {
  assert.throws(() => parseEmbed('<html></html>'));
});
