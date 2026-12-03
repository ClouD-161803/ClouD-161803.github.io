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
