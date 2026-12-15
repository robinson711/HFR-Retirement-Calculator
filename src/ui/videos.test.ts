import { loadVideos, videoForTab, videoSource } from './videos';

describe('videoSource', () => {
  it('plays YouTube links through the privacy-enhanced player', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s',
      'https://youtu.be/dQw4w9WgXcQ?si=abc',
      'https://youtube.com/shorts/dQw4w9WgXcQ',
      'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
    ]) {
      expect(videoSource(url)).toEqual({
        kind: 'iframe',
        host: 'YouTube',
        src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0',
        watchUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      });
    }
  });
  it('plays Vimeo links, keeping the unlisted-video hash, with Do Not Track on', () => {
    expect(videoSource('https://vimeo.com/123456789')).toMatchObject({ kind: 'iframe', host: 'Vimeo', src: 'https://player.vimeo.com/video/123456789?dnt=1&autoplay=1' });
    expect(videoSource('https://vimeo.com/123456789/abcdef1234')).toMatchObject({ src: 'https://player.vimeo.com/video/123456789?dnt=1&autoplay=1&h=abcdef1234' });
  });
  it('plays files kept with the site and links to anything else', () => {
    expect(videoSource('videos/intro.mp4')).toEqual({ kind: 'file', src: 'videos/intro.mp4' });
    expect(videoSource('/videos/intro.mp4')).toEqual({ kind: 'file', src: 'videos/intro.mp4' });
    expect(videoSource('https://drive.google.com/file/d/x/view')).toEqual({ kind: 'link', host: 'drive.google.com', href: 'https://drive.google.com/file/d/x/view' });
    expect(videoSource('')).toEqual({ kind: 'none' });
    expect(videoSource('javascript:alert(1)')).toEqual({ kind: 'none' });
    expect(videoSource('notes.txt')).toEqual({ kind: 'none' });
  });
});

describe('loadVideos', () => {
  it('skips entries without a title and ignores unknown tabs', () => {
    const v = loadVideos({ videos: [{ title: ' Intro ', url: '', tab: 'nope' }, { description: 'no title' }, { title: 'Pension', url: 'https://youtu.be/dQw4w9WgXcQ', tab: 'pension', length: '5:00' }] });
    expect(v).toEqual([
      { title: 'Intro', description: undefined, url: undefined, length: undefined, tab: undefined },
      { title: 'Pension', description: undefined, url: 'https://youtu.be/dQw4w9WgXcQ', length: '5:00', tab: 'pension' },
    ]);
    expect(videoForTab('pension', v)).toBe(1);
    expect(videoForTab('you', v)).toBe(-1);
    expect(loadVideos({})).toEqual([]);
  });
  it('the shipped data file is valid', () => {
    expect(() => loadVideos()).not.toThrow();
  });
});
