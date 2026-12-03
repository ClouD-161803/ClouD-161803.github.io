// parseEmbed reads from the HTML of a Spotify embed page what its player shows before it has loaded:
// the cover, the owner and the first tracks. the page carries it in the JSON of its __NEXT_DATA__ script
export function parseEmbed(html) {
  const json = html.match(/<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/s)?.[1];
  if (!json) throw new Error('no __NEXT_DATA__ in the embed page');
  const entity = JSON.parse(json).props.pageProps.state.data.entity;
  const clock = (ms) => {
    const seconds = Math.floor(ms / 1000);
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  };
  return {
    cover: entity.coverArt.sources[0].url,
    owner: entity.subtitle,
    tracks: entity.trackList.slice(0, 4).map((track) => ({
      title: track.title,
      artist: track.subtitle,
      duration: clock(track.duration),
      explicit: track.isExplicit,
    })),
  };
}

// parsePage returns the name, the description and the number of tracks of a playlist, read from the
// meta tags of its page on Spotify. some descriptions are escaped twice by Spotify, and an empty
// description is replaced with the line "Playlist · <owner> · <n> items"
export function parsePage(html) {
  const meta = (key) => html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1];
  const name = meta('og:title');
  const tracks = Number(meta('music:song_count'));
  if (name === undefined || !Number.isInteger(tracks)) throw new Error('no meta tags in the playlist page');
  const unescape = (text) => {
    const once = text
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
      .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    return once === text ? text : unescape(once);
  };
  const description = unescape(meta('og:description') ?? '').trim();
  return {
    name: unescape(name).trim(),
    description: /^Playlist · .* · \d+ items/.test(description) ? '' : description,
    tracks,
  };
}
