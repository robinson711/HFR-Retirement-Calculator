// Tutorial videos listed on the Videos tab. The list lives in src/data/videos.json so it can be changed without
// touching code. Nothing here loads anything: a video's player is only created after the user presses Play.
import data from '../data/videos.json';
import type { GuideTab } from './Guide';

export interface VideoEntry {
  title: string;
  description?: string;
  url?: string;
  length?: string;
  tab?: GuideTab;
}

export type VideoSource =
  | { kind: 'none' }
  | { kind: 'iframe'; host: 'YouTube' | 'Vimeo'; src: string; watchUrl: string }
  | { kind: 'file'; src: string }
  | { kind: 'link'; host: string; href: string };

const TABS: readonly GuideTab[] = ['you', 'pension', 'savings', 'plan', 'compare', 'survivors', 'summary', 'rules'];
const YT_ID = /^[\w-]{11}$/;

/** Works out how to play a video from the address in the data file. Any host works; YouTube and Vimeo play in the page. */
export function videoSource(raw: string | undefined): VideoSource {
  const url = (raw ?? '').trim();
  if (!url) return { kind: 'none' };
  // A file kept with the site (public/videos/...). Played by the browser's own player; no other host is involved.
  if (!/^[a-z][a-z\d+.-]*:/i.test(url) && !url.startsWith('//')) {
    return /\.(mp4|webm|m4v|mov)$/i.test(url.split(/[?#]/)[0]!) ? { kind: 'file', src: url.replace(/^\.?\//, '') } : { kind: 'none' };
  }
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { kind: 'none' };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { kind: 'none' };
  const host = u.hostname.replace(/^(www\.|m\.)/, '');
  const parts = u.pathname.split('/').filter(Boolean);

  let yt: string | undefined;
  if (host === 'youtu.be') yt = parts[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (parts[0] === 'watch') yt = u.searchParams.get('v') ?? undefined;
    else if (['embed', 'shorts', 'live', 'v'].includes(parts[0] ?? '')) yt = parts[1];
  }
  if (yt && YT_ID.test(yt)) {
    // youtube-nocookie.com is YouTube's privacy-enhanced mode: no tracking cookies until the viewer plays the video.
    return { kind: 'iframe', host: 'YouTube', src: `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&rel=0`, watchUrl: `https://www.youtube.com/watch?v=${yt}` };
  }

  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const p = host === 'player.vimeo.com' && parts[0] === 'video' ? parts.slice(1) : parts;
    const id = p[0];
    if (id && /^\d+$/.test(id)) {
      // Unlisted Vimeo videos carry a privacy hash, either as a second path part or as ?h=.
      const h = u.searchParams.get('h') ?? (p[1] && /^[\da-f]+$/i.test(p[1]) ? p[1] : null);
      const q = new URLSearchParams({ dnt: '1', autoplay: '1' });
      if (h) q.set('h', h);
      return { kind: 'iframe', host: 'Vimeo', src: `https://player.vimeo.com/video/${id}?${q}`, watchUrl: url };
    }
  }

  return { kind: 'link', host, href: url };
}

/** The list from the data file, cleaned: entries without a title are skipped and an unknown tab is ignored. */
export function loadVideos(raw: unknown = data): VideoEntry[] {
  const list = (raw as { videos?: unknown })?.videos;
  if (!Array.isArray(list)) return [];
  return list.flatMap((v): VideoEntry[] => {
    if (!v || typeof v !== 'object') return [];
    const o = v as Record<string, unknown>;
    const str = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : undefined);
    const title = str(o.title);
    if (!title) return [];
    const tab = str(o.tab);
    return [
      {
        title,
        description: str(o.description),
        url: str(o.url),
        length: str(o.length),
        tab: tab && (TABS as readonly string[]).includes(tab) ? (tab as GuideTab) : undefined,
      },
    ];
  });
}

export const VIDEOS = loadVideos();

export const videoId = (i: number) => `video-${i + 1}`;

/** The first posted video for a tab, if there is one, so the guide can point to it. */
export function videoForTab(tab: GuideTab, videos: VideoEntry[] = VIDEOS): number {
  return videos.findIndex((v) => v.tab === tab && videoSource(v.url).kind !== 'none');
}
