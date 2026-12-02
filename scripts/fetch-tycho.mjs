// downloads the pages listed in src/data/tycho.json from the latest release of beeson-group/tycho into
// public/tycho/<slug>/, which is gitignored. each page is saved as index.html, its poster as poster.png,
// and its preview as preview.html. the preview is made from <slug>-slide.html when one is attached to the
// release, and from the page otherwise (see tycho-preview.mjs). the folder of a demo missing from the
// release is deleted. after a failed request the files of an earlier run are kept and the script exits
// with 0, hence a build without network still passes
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { previewOf } from './tycho-preview.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const demos = JSON.parse(await readFile(path.join(root, 'src/data/tycho.json'), 'utf8'));
const outDir = path.join(root, 'public/tycho');
const apiBase = process.env.GITHUB_API_BASE ?? 'https://api.github.com';

const headers = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'claudiovestini.com-build',
  'X-GitHub-Api-Version': '2022-11-28',
};
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
const reason = (error) => (error instanceof Error ? error.message : error);

async function download(url) {
  const response = await fetch(url, { headers: { 'User-Agent': headers['User-Agent'] }, signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

let release;
try {
  const response = await fetch(`${apiBase}/repos/beeson-group/tycho/releases/latest`, { headers, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  release = await response.json();
} catch (error) {
  console.warn(`fetch-tycho: release not read (${reason(error)}), the pages downloaded before are kept`);
  process.exit(0);
}

const assets = new Map(release.assets.map((asset) => [asset.name, asset.browser_download_url]));
const shown = [];
for (const { slug } of demos) {
  const dir = path.join(outDir, slug);
  if (!assets.has(`${slug}.html`) || !assets.has(`${slug}.png`)) {
    await rm(dir, { recursive: true, force: true });
    continue;
  }
  try {
    const page = await download(assets.get(`${slug}.html`));
    const poster = await download(assets.get(`${slug}.png`));
    const slide = assets.has(`${slug}-slide.html`) ? (await download(assets.get(`${slug}-slide.html`))).toString('utf8') : page.toString('utf8');
    const preview = previewOf(slide);
    if (preview === null) console.warn(`fetch-tycho: the viewer of ${slug} is made in a script, hence its preview is the page with every control`);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'index.html'), page);
    await writeFile(path.join(dir, 'poster.png'), poster);
    await writeFile(path.join(dir, 'preview.html'), preview ?? slide);
    shown.push(slug);
  } catch (error) {
    console.warn(`fetch-tycho: ${slug} not downloaded (${reason(error)}), the earlier download is kept`);
  }
}
console.log(`fetch-tycho: ${release.tag_name}, ${shown.length} of ${demos.length} demos downloaded${shown.length ? ` (${shown.join(', ')})` : ''}`);
