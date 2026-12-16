// Videos tab: Corey's tutorial videos, listed from src/data/videos.json. One large player shows the chosen video,
// with a short numbered list beside it (below it on a phone). The site promises that nothing is sent
// anywhere, so no player, thumbnail or script from a video host loads with the page. A player is created only
// when the user presses Play on that video, and the card says which site it will load from.
import { useEffect, useRef, useState } from 'react';
import { GUIDE_STEPS, type GuideTab } from '../Guide';
import { Note } from '../components';
import { VIDEOS, videoId, videoSource, type VideoEntry } from '../videos';

const tabTitle = (tab: GuideTab) => GUIDE_STEPS.find((s) => s.tab === tab)?.title ?? tab;

function Player({ video, n, autoStart, onStart }: { video: VideoEntry; n: number; autoStart: boolean; onStart: () => void }) {
  const src = videoSource(video.url);
  // Starts already playing only when the user has pressed Play on an earlier video and then picked this one.
  const [playing, setPlaying] = useState(autoStart);
  const frameRef = useRef<HTMLIFrameElement | HTMLVideoElement | null>(null);
  const pressed = useRef(false);
  useEffect(() => {
    // Move focus into the player only after Play on this video, not when a pick from the list swaps it in.
    if (playing && pressed.current) frameRef.current?.focus();
  }, [playing]);
  const label = `Video ${n}: ${video.title}`;

  if (src.kind === 'none') {
    return (
      <div className="video-frame video-soon">
        <span>Coming soon</span>
      </div>
    );
  }
  if (src.kind === 'link') {
    return (
      <div className="video-frame video-poster">
        <a className="button video-play" href={src.href} target="_blank" rel="noopener noreferrer">
          Watch on {src.host}
          <span className="visually-hidden"> (opens a new tab): {video.title}</span>
        </a>
        <span className="video-host">Opens {src.host} in a new tab</span>
      </div>
    );
  }
  if (playing) {
    return (
      <div className="video-frame">
        {src.kind === 'iframe' ? (
          <iframe
            ref={(el) => {
              frameRef.current = el;
            }}
            src={src.src}
            title={label}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            // The site sends no referrer by default, but YouTube refuses to play an embed without one (Error 153).
            // This sends only the site's address (not the page or anything you typed) to the video host.
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <video
            ref={(el) => {
              frameRef.current = el;
            }}
            src={src.src}
            controls
            autoPlay
            playsInline
            aria-label={label}
          />
        )}
      </div>
    );
  }
  return (
    <div className="video-frame video-poster">
      <button type="button" className="button video-play" onClick={() => {
          pressed.current = true;
          setPlaying(true);
          onStart();
        }}>
        <span className="video-play-icon" aria-hidden="true" />
        Play video<span className="visually-hidden">: {video.title}</span>
      </button>
      <span className="video-host">{src.kind === 'iframe' ? `Loads from ${src.host} when you press Play` : 'Plays from this site'}</span>
    </div>
  );
}

export function Videos({
  videos = VIDEOS,
  selected = 0,
  onSelect,
  onGuide,
}: {
  videos?: VideoEntry[];
  selected?: number;
  onSelect?: (index: number) => void;
  onGuide: () => void;
}) {
  // One player at a time: the list picks which video it shows. The page keeps the pick so the guide can open a video.
  const [own, setOwn] = useState(selected);
  const current = onSelect ? selected : own;
  const setPick = onSelect ?? setOwn;
  // On a phone the list sits below the player, so bring the player back into view after a pick.
  const pick = (k: number) => {
    setPick(k);
    setTimeout(() => document.getElementById('video-player')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }), 0);
  };
  const i = Math.min(Math.max(current, 0), Math.max(videos.length - 1, 0));
  // Once a video has been played, picking another plays it straight away; before that, a pick only changes the title.
  const [started, setStarted] = useState(false);
  const posted = videos.filter((v) => videoSource(v.url).kind !== 'none').length;
  const external = videos.some((v) => ['iframe', 'link'].includes(videoSource(v.url).kind));
  const v = videos[i];
  const src = v ? videoSource(v.url) : undefined;
  return (
    <div className="stack">
      <Note>
        Short videos that walk through the estimator, in order. They show example numbers; yours will be different, and every result is an estimate.{' '}
        {external
          ? 'Nothing loads from a video site until you press Play on a video. Then that video comes from the site named on it, such as YouTube, which can see your visit.'
          : 'The videos play from this site, and a video loads only when you press Play.'}{' '}
        Your inputs are never sent.
      </Note>
      {posted === 0 && (
        <div className="card video-empty">
          <h2>Video tutorials are on the way</h2>
          <p>
            {videos.length > 0
              ? 'The videos below will appear here as they are posted.'
              : 'They will appear here as they are posted.'}{' '}
            Until then, the step-by-step guide above each tab covers the same ground.
          </p>
          <button type="button" className="button secondary" onClick={onGuide}>
            Start the step-by-step guide
          </button>
        </div>
      )}
      {v && (
        <div className="video-layout">
          <section className="card video-main" id="video-player" tabIndex={-1} aria-labelledby="video-now-title">
            <Player key={i} video={v} n={i + 1} autoStart={started} onStart={() => setStarted(true)} />
            <div className="video-meta">
              <h2 id="video-now-title" className="video-title">
                <span className="video-num">
                  Video {i + 1} of {videos.length}
                  {i === 0 && <span className="video-start"> · Start here</span>}
                </span>{' '}
                {v.title}
              </h2>
              {v.length && <span className="video-length">{v.length}</span>}
            </div>
            {v.description && <p className="video-desc">{v.description}</p>}
            {(v.tab || src?.kind === 'iframe' || i + 1 < videos.length) && (
              <p className="hint video-links">
                {v.tab && <span>Goes with the {tabTitle(v.tab)} tab.</span>}
                {src?.kind === 'iframe' && (
                  <a href={src.watchUrl} target="_blank" rel="noopener noreferrer">
                    Watch on {src.host} instead<span className="visually-hidden"> (opens a new tab)</span>
                  </a>
                )}
                {i + 1 < videos.length && (
                  <button type="button" className="link-button" onClick={() => pick(i + 1)}>
                    Next: {videos[i + 1]!.title}
                    <span aria-hidden="true"> →</span>
                  </button>
                )}
              </p>
            )}
          </section>
          {videos.length > 1 && (
            <nav className="card video-playlist" aria-label="All videos">
              <h2 className="video-playlist-title">All videos</h2>
              <ol className="video-list">
                {videos.map((item, k) => {
                  const soon = videoSource(item.url).kind === 'none';
                  return (
                    <li key={k} id={videoId(k)}>
                      <button
                        type="button"
                        className={`video-pick${k === i ? ' current' : ''}`}
                        aria-current={k === i ? 'true' : undefined}
                        onClick={() => pick(k)}
                      >
                        <span className="video-pick-num" aria-hidden="true">
                          {k + 1}
                        </span>
                        <span className="video-pick-title">
                          <span className="visually-hidden">Video {k + 1}: </span>
                          {item.title}
                          {k === 0 && <span className="video-start-chip">Start here</span>}
                        </span>
                        <span className="video-pick-length">{soon ? 'Coming soon' : item.length}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>
          )}
        </div>
      )}
    </div>
  );
}
