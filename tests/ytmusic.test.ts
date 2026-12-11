import { describe, it, expect } from 'vitest';
import { parseSearch, bigThumb } from '../src/lib/ytmusic';

const run = (text: string) => ({ text });
const item = (id: string, title: string, meta: string[]) => ({
  musicResponsiveListItemRenderer: {
    playlistItemData: { videoId: id },
    thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://lh3.googleusercontent.com/x=w60-h60-l90-rj' }] } } },
    flexColumns: [
      { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [run(title)] } } },
      { musicResponsiveListItemFlexColumnRenderer: { text: { runs: meta.flatMap((m, i) => (i ? [run(' • '), run(m)] : [run(m)])) } } },
    ],
  },
});
const response = (items: unknown[]) => ({
  contents: { tabbedSearchResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [{ musicShelfRenderer: { contents: items } }] } } } }] } },
});

describe('YouTube Music search parser', () => {
  it('reads title, artist, album, duration and big art', () => {
    const [t] = parseSearch(response([item('NJAv_7lHUIU', 'Kesariya', ['Arijit Singh', 'Brahmastra', '4:29'])]));
    expect(t).toMatchObject({ id: 'yt:NJAv_7lHUIU', src: 'NJAv_7lHUIU', kind: 'youtube', title: 'Kesariya', artist: 'Arijit Singh', meta: 'Brahmastra · 4:29' });
    expect(t.art).toContain('=w544-h544');
  });
  it('skips rows without a video and survives odd shapes', () => {
    expect(parseSearch(response([{ musicResponsiveListItemRenderer: { flexColumns: [] } }]))).toEqual([]);
    expect(parseSearch({})).toEqual([]);
    expect(bigThumb(undefined)).toBeUndefined();
  });
});
