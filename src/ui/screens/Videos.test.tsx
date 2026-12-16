// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach } from 'vitest';
import { Videos } from './Videos';

afterEach(cleanup);

describe('Videos tab', () => {
  it('shows a friendly empty state when nothing is posted', () => {
    render(<Videos videos={[]} onGuide={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Video tutorials are on the way' })).toBeTruthy();
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('loads no player until Play is pressed, then the privacy-enhanced YouTube player', async () => {
    render(
      <Videos
        videos={[
          { title: 'Start here', url: 'https://youtu.be/dQw4w9WgXcQ', length: '3:10', tab: 'you' },
          { title: 'Pension', url: '' },
        ]}
        onGuide={() => {}}
      />,
    );
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByText('Coming soon')).toBeTruthy();
    expect(screen.queryByText('Video tutorials are on the way')).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Play video.*Start here/ }));
    });
    const frame = document.querySelector('iframe')!;
    expect(frame.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0');
    expect(frame.getAttribute('title')).toBe('Video 1: Start here');
    expect(document.activeElement).toBe(frame);
  });

  it('plays a video kept with the site only after Play, with no outside player', async () => {
    render(<Videos videos={[{ title: 'Getting started', url: 'videos/01-getting-started.mp4', length: '1:34' }]} onGuide={() => {}} />);
    expect(document.querySelector('video')).toBeNull();
    expect(screen.getByText('Plays from this site')).toBeTruthy();
    expect(screen.getByText(/The videos play from this site/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Play video.*Getting started/ }));
    });
    const video = document.querySelector('video')!;
    expect(video.getAttribute('src')).toBe('videos/01-getting-started.mp4');
    expect(document.querySelector('iframe')).toBeNull();
  });
});

describe('one player with a list', () => {
  const list = [
    { title: 'Getting started', url: 'videos/01-getting-started.mp4', length: '1:34' },
    { title: 'Pension', url: 'videos/02-pension.mp4', length: '1:09' },
    { title: 'Later', url: '' },
  ];

  it('shows one player, marks video 1 Start here, and swaps the video when a title is picked', async () => {
    render(<Videos videos={list} onGuide={() => {}} />);
    expect(screen.getAllByRole('button', { name: /Play video/ })).toHaveLength(1);
    expect(screen.getByRole('heading', { name: /Video 1 of 3.*Start here.*Getting started/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Video 1: Getting started/ }).getAttribute('aria-current')).toBe('true');
    expect(screen.getByText('Coming soon')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Video 2: Pension/ }));
    });
    expect(screen.getByRole('heading', { name: /Video 2 of 3.*Pension/ })).toBeTruthy();
    // Picking a title doesn't load the video; Play still does.
    expect(document.querySelector('video')).toBeNull();
  });

  it('after Play, picking another title or Next plays that one', async () => {
    render(<Videos videos={list} onGuide={() => {}} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Play video.*Getting started/ }));
    });
    expect(document.querySelector('video')!.getAttribute('src')).toBe('videos/01-getting-started.mp4');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Next: Pension/ }));
    });
    expect(document.querySelectorAll('video')).toHaveLength(1);
    expect(document.querySelector('video')!.getAttribute('src')).toBe('videos/02-pension.mp4');
  });
});

describe('videos.json', () => {
  it('lists the 8 tutorials, each pointing at a file in public/videos', async () => {
    // node:fs through a variable, because the app's type settings leave out Node's types.
    const fsName = 'node:fs';
    const { statSync, existsSync } = (await import(/* @vite-ignore */ fsName)) as {
      statSync: (p: string) => { size: number };
      existsSync: (p: string) => boolean;
    };
    const { VIDEOS, videoSource } = await import('../videos');
    expect(VIDEOS).toHaveLength(8);
    for (const v of VIDEOS) {
      const src = videoSource(v.url);
      expect(src.kind).toBe('file');
      const path = `public/${(src as { src: string }).src}`;
      expect(existsSync(path), path).toBe(true);
      expect(statSync(path).size).toBeLessThan(50 * 1024 * 1024);
    }
  });
});
