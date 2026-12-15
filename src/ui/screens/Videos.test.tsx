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
});
