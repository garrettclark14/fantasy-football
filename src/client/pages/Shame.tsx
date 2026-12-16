/* Homepage: the arcade "Wall of Shame" for the lowest score of the latest completed week. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLeague } from '../api';
import { weeklyLoser, type WeeklyLoser } from '../../core/weeklyLoser';
import { H, ShameScene, W, type ShameData } from '../shame/scene';
import { ShameSound } from '../shame/sound';
import '../styles/shame.css';

const FONT_SPEC = '8px "Press Start 2P"';

/** Resolves once Press Start 2P is ready (or after 3 s, falling back to monospace). */
function useArcadeFont() {
  const [ready, setReady] = useState(() => !!document.fonts?.check?.(FONT_SPEC) && document.fonts.status === 'loaded');
  useEffect(() => {
    if (ready) return;
    let done = false;
    const finish = () => { if (!done) { done = true; setReady(true); } };
    const timer = window.setTimeout(finish, 3000);
    document.fonts?.load(FONT_SPEC).then(finish, finish) ?? finish();
    return () => { done = true; window.clearTimeout(timer); };
  }, [ready]);
  return ready;
}

function useReducedMotion() {
  const q = '(prefers-reduced-motion: reduce)';
  const [r, setR] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const mq = window.matchMedia(q); const f = () => setR(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); }, []);
  return r;
}

/** Biggest crisp scale for the 320x180 canvas: whole-number steps when there's room, otherwise fit the width. */
function useCanvasWidth(ref: React.RefObject<HTMLDivElement | null>) {
  const [w, setW] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const avail = el.clientWidth;
      const maxH = Math.max(180, window.innerHeight - 300);
      let s = Math.min(avail / W, maxH / H);
      if (s >= 2) s = Math.floor(s);
      setW(Math.max(1, Math.floor(W * Math.min(s, avail / W))));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener('resize', fit);
    return () => { ro.disconnect(); window.removeEventListener('resize', fit); };
  }, [ref]);
  return w;
}

function EnterButton() {
  return <Link to="/league" className="arcade-btn enter">ENTER LEAGUE SITE</Link>;
}

function ArcadeMessage({ text, blink = false, children }: { text: string; blink?: boolean; children?: React.ReactNode }) {
  return (
    <div className="shame-screen message">
      <p className={`arcade-msg ${blink ? 'blink' : ''}`}>{text}</p>
      {children}
    </div>
  );
}

export function ShamePage() {
  const { state, error, connection } = useLeague();
  const loser = useMemo(() => weeklyLoser(state), [state]);
  const fontReady = useArcadeFont();
  const reduced = useReducedMotion();
  const loading = !state && !error && connection !== 'offline';

  if (loading) {
    return (
      <section className="shame-page" aria-busy="true">
        <h1 className="sr-only">Wall of Shame</h1>
        <div className="shame-cabinet"><ArcadeMessage text="INSERT COIN..." blink /></div>
        <p className="sr-only" role="status">Loading this week's scores</p>
      </section>
    );
  }
  if (!loser) {
    return (
      <section className="shame-page">
        <h1 className="sr-only">Wall of Shame</h1>
        <div className="shame-cabinet">
          <ArcadeMessage text="NO LOSER YET">
            <p className="arcade-sub">{state ? 'No week has finished yet. Check back after the games.' : 'Scores could not be loaded right now.'}</p>
          </ArcadeMessage>
        </div>
        <div className="shame-controls"><EnterButton /></div>
      </section>
    );
  }
  return <ShameStage loser={loser} fontReady={fontReady} reduced={reduced} />;
}

function ShameStage({ loser, fontReady, reduced }: { loser: WeeklyLoser; fontReady: boolean; reduced: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<ShameScene | null>(null);
  const soundRef = useRef<ShameSound | null>(null);
  const [soundOn, setSoundOn] = useState(false);
  const [canvasFailed, setCanvasFailed] = useState(false);
  const width = useCanvasWidth(wrapRef);
  const tied = loser.losers.length > 1;
  const data: ShameData = useMemo(() => ({ week: loser.week, teamName: loser.teamName, managerName: loser.managerName, points: loser.points }),
    [loser.week, loser.teamName, loser.managerName, loser.points]);
  const freezeAt = useMemo(() => { const v = new URLSearchParams(window.location.search).get('shameAt'); return v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null; }, []);

  // Sound lives for the whole visit to this page and is closed when leaving it.
  useEffect(() => {
    const s = new ShameSound();
    soundRef.current = s;
    const onVis = () => (document.visibilityState === 'hidden' ? s.pause() : s.resume());
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); s.dispose(); soundRef.current = null; };
  }, []);

  // (Re)build the scene when the loser changes (a new week finishes) or the font arrives.
  useEffect(() => {
    if (!fontReady || !canvasRef.current) return;
    let scene: ShameScene;
    try {
      scene = new ShameScene(canvasRef.current, data, { still: reduced, freezeAt, onCue: (c) => soundRef.current?.play(c) });
    } catch { setCanvasFailed(true); return; }
    sceneRef.current = scene;
    soundRef.current?.stopAll();
    scene.play();
    return () => { scene.destroy(); sceneRef.current = null; };
  }, [data, fontReady, reduced, freezeAt]);

  const replay = () => { soundRef.current?.stopAll(); sceneRef.current?.play(); };
  const toggleSound = () => {
    const s = soundRef.current;
    if (!s) return;
    if (soundOn) { s.disable(); setSoundOn(false); } else if (s.enable()) setSoundOn(true);
  };

  const pts = loser.points.toFixed(2);
  const names = loser.losers.map((l) => l.teamName).join(' and ');
  return (
    <section className="shame-page" aria-labelledby="shame-title">
      <h1 id="shame-title" className="sr-only">Wall of Shame: week {loser.week} loser</h1>
      <div className="shame-cabinet" ref={wrapRef}>
        <div className="shame-screen" style={width ? { width } : undefined}>
          {canvasFailed
            ? <div className="message"><p className="arcade-msg">GAME OVER</p></div>
            : <canvas ref={canvasRef} width={W} height={H} role="img"
                aria-label={`Arcade animation: ${names}'s sad football player shotguns a beer in the rain. Game over.`} />}
          {!fontReady && !canvasFailed && <div className="message overlay"><p className="arcade-msg blink">INSERT COIN...</p></div>}
          <div className="crt" aria-hidden="true" />
        </div>
      </div>

      <div className="shame-controls">
        <EnterButton />
        {!reduced && freezeAt == null && <button type="button" className="arcade-btn" onClick={replay}>REPLAY SHAME</button>}
        <button type="button" className={`arcade-btn ${soundOn ? 'on' : ''}`} onClick={toggleSound} aria-pressed={soundOn}>
          8-BIT SOUND FX: {soundOn ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="shame-card">
        <p className="shame-card-title">WEEK {loser.week} {tied ? `LOSERS (TIED ${loser.losers.length} WAYS)` : 'LOSER'}</p>
        <ul className="shame-losers">
          {loser.losers.map((l) => (
            <li key={l.teamId}><span className="t">{l.teamName}</span> <span className="m">managed by {l.manager}</span> <span className="p">{pts} pts</span></li>
          ))}
        </ul>
        <p className="shame-due">Punishment due: shotgun a beer.</p>
        <details className="shame-all">
          <summary>All week {loser.week} scores</summary>
          <ol>
            {loser.compared.map((c) => <li key={c.teamId}><span>{c.teamName}</span> <span className="m">{c.manager}</span> <b>{c.points.toFixed(2)}</b></li>)}
          </ol>
        </details>
        {reduced && <p className="dim small">Motion is reduced on this device, so the final scene is shown as a still image.</p>}
      </div>
    </section>
  );
}
