// refreshes src/data/playlist-cards.json with what the Spotify player of each playlist in playlists.json
// shows before it has loaded (see playlist-card.mjs). the music page draws it in the place of the
// player until the player is ready. a failed request keeps the cached entry and the script still exits
// 0, hence a build without network passes
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEmbed } from './playlist-card.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cardsPath = path.join(root, 'src/data/playlist-cards.json');
const { playlists } = JSON.parse(await readFile(path.join(root, 'src/data/playlists.json'), 'utf8'));

let previous = {};
try {
  previous = JSON.parse(await readFile(cardsPath, 'utf8'));
} catch {}

const cards = {};
for (const { id } of playlists) {
  try {
    const response = await fetch(`https://open.spotify.com/embed/playlist/${id}`, {
      headers: { 'User-Agent': 'claudiovestini.com-build' },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    cards[id] = parseEmbed(await response.text());
  } catch (error) {
    console.warn(`fetch-playlists: ${id} not read (${error instanceof Error ? error.message : error}), ${previous[id] ? 'cached entry kept' : 'skipped'}`);
    if (previous[id]) cards[id] = previous[id];
  }
}

const json = `${JSON.stringify(cards, null, 2)}\n`;
if (json !== `${JSON.stringify(previous, null, 2)}\n`) await writeFile(cardsPath, json);
console.log(`fetch-playlists: ${Object.keys(cards).length} playlists`);
