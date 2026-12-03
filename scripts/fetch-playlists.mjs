// refreshes src/data/playlist-cards.json with what the Spotify player of each playlist in playlists.json
// shows before it has loaded (see playlist-card.mjs). the music page draws it in the place of the
// player until the player is ready. the name, the description and the number of tracks in
// playlists.json are refreshed from the page of each playlist. a failed request keeps the cached entry
// and the script still exits 0, hence a build without network passes
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEmbed, parsePage } from './playlist-card.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cardsPath = path.join(root, 'src/data/playlist-cards.json');
const listPath = path.join(root, 'src/data/playlists.json');
const listText = await readFile(listPath, 'utf8');
const list = JSON.parse(listText);
const { playlists } = list;

let previous = {};
try {
  previous = JSON.parse(await readFile(cardsPath, 'utf8'));
} catch {}

const read = async (url) => {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'claudiovestini.com-build' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
};

const cards = {};
for (const playlist of playlists) {
  const { id } = playlist;
  try {
    Object.assign(playlist, parsePage(await read(playlist.url)));
  } catch (error) {
    console.warn(`fetch-playlists: page of ${id} not read (${error instanceof Error ? error.message : error}), name and description kept`);
  }
  try {
    cards[id] = parseEmbed(await read(`https://open.spotify.com/embed/playlist/${id}`));
  } catch (error) {
    console.warn(`fetch-playlists: ${id} not read (${error instanceof Error ? error.message : error}), ${previous[id] ? 'cached entry kept' : 'skipped'}`);
    if (previous[id]) cards[id] = previous[id];
  }
}

const json = `${JSON.stringify(cards, null, 2)}\n`;
if (json !== `${JSON.stringify(previous, null, 2)}\n`) await writeFile(cardsPath, json);
const listJson = `${JSON.stringify(list, null, 2)}\n`;
if (listJson !== listText) await writeFile(listPath, listJson);
console.log(`fetch-playlists: ${Object.keys(cards).length} playlists`);
