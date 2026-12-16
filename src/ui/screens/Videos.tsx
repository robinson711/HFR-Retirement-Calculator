// Videos tab: Corey's tutorial videos, listed from src/data/videos.json. The site promises that nothing is sent
// anywhere, so no player, thumbnail or script from a video host loads with the page. A player is created only
// when the user presses Play on that video, and the card says which site it will load from.
import { useEffect, useRef, useState } from 'react';
import { GUIDE_STEPS, type GuideTab } from '../Guide';
import { Note } from '../components';
import { VIDEOS, videoId, videoSource, type VideoEntry } from '../videos';

const tabTitle = (tab: GuideTab) => GUIDE_STEPS.find((s) => s.tab === tab)?.title ?? tab;

function Player({ video, n }: { video: VideoEntry; n: number }) {
  const src = videoSource(video.url);
  const [playing, setPlaying] = useState(false);
  const frameRef = useRef<HTMLIFrameElement | HTMLVideoElement | null>(null);
  useEffect(() => {
    if (playing) frameRef.current?.focus();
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
      <button type="button" className="button video-play" onClick={() => setPlaying(true)}>
        <span className="video-play-icon" aria-hidden="true" />
        Play video<span className="visually-hidden">: {video.title}</span>
      </button>
      <span className="video-host">{src.kind === 'iframe' ? `Loads from ${src.host} when you press Play` : 'Plays from this site'}</span>
    </div>
  );
}

export function Videos({ videos = VIDEOS, onGuide }: { videos?: VideoEntry[]; onGuide: () => void }) {
  const posted = videos.filter((v) => videoSource(v.url).kind !== 'none').length;
  const external = videos.some((v) => ['iframe', 'link'].includes(videoSource(v.url).kind));
  return (
    <div className="stack">
      <Note>
        Short videos that walk through the estimator. They show example numbers; yours will be different, and every result is an estimate.{' '}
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
      {videos.length > 0 && (
        <ol className="video-list">
          {videos.map((v, i) => {
            const src = videoSource(v.url);
            return (
              <li key={i} id={videoId(i)} className="card video-card" tabIndex={-1}>
                <Player video={v} n={i + 1} />
                <div className="video-meta">
                  <h2 id={`${videoId(i)}-title`} className="video-title">
                    <span className="video-num">Video {i + 1}</span> {v.title}
                  </h2>
                  {v.length && <span className="video-length">{v.length}</span>}
                </div>
                {v.description && <p className="video-desc">{v.description}</p>}
                {(v.tab || src.kind === 'iframe') && (
                  <p className="hint video-links">
                    {v.tab && <span>Goes with the {tabTitle(v.tab)} tab.</span>}
                    {src.kind === 'iframe' && (
                      <a href={src.watchUrl} target="_blank" rel="noopener noreferrer">
                        Watch on {src.host} instead<span className="visually-hidden"> (opens a new tab)</span>
                      </a>
                    )}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
