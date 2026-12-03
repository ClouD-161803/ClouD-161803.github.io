import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

function sourcesFor(pathname: string): string[] {
  const path = pathname.replace(/\/$/, '') || '/';
  if (path === '/') {
    return [
      'src/pages/index.astro',
      'src/components/TychoPicks.astro',
      'src/content/about.md',
      'src/data/publications.json',
      'src/data/tycho.json',
    ];
  }
  if (path === '/404') return ['src/pages/404.astro'];
  if (path === '/research') return ['src/pages/research.astro', 'src/data/publications.json'];
  if (path === '/projects') return ['src/pages/projects.astro', 'src/data/projects.json', 'src/data/github-cache.json'];
  if (path === '/talks') return ['src/pages/talks.astro', 'src/data/talks.json'];
  if (path === '/music') return ['src/pages/music.astro', 'src/data/playlists.json', 'src/data/playlist-cards.json'];
  if (path === '/essays') return ['src/pages/essays/index.astro', 'src/content/essays'];
  if (path.startsWith('/essays/')) {
    const slug = path.slice('/essays/'.length);
    const content = ['md', 'mdx'].map((extension) => `src/content/essays/${slug}.${extension}`).find(existsSync);
    return ['src/pages/essays/[slug].astro', ...(content ? [content] : [])];
  }
  if (path === '/art') return ['src/pages/art.astro', 'src/data/art.json'];
  if (path.startsWith('/art/')) return ['src/pages/art/[key].astro', 'src/data/art.json'];
  if (path === '/photography') return ['src/pages/photography.astro', 'src/data/photography.json'];
  if (path.startsWith('/photography/')) return ['src/pages/photography/[slug].astro', 'src/data/photography.json'];
  if (path === '/tycho') return ['src/pages/tycho.astro', 'src/data/tycho.json'];
  return ['src/pages/404.astro'];
}

export function updatedDate(pathname: string): Date {
  const sources = sourcesFor(pathname);
  if (sources.length === 0) return new Date(0);
  const iso = execFileSync('git', ['log', '-1', '--format=%cI', '--', ...sources], { encoding: 'utf8' }).trim();
  return new Date(iso || 0);
}
