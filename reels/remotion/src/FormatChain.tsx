// L13 "math chain" look + F14 evolution chain: CSV → JSON → Parquet → Delta Lake → Iceberg.
// The same 12 values (4 rows × 3 columns) stay on screen the whole time and MORPH between layouts;
// nothing is cut. KaTeX header per chapter, chapter rail as the tracker, karaoke captions from the engine.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import katex from 'katex';
import 'katex/dist/katex.min.css';

type Word = [string, number, number];
type Cap = [number, number, [string, number, boolean][]];
export type ChainProps = {cues: Record<string, number>; caps: Cap[]};

const BG = '#06080f', GOLD = '#f5a623', RED = '#e5484d', TEAL = '#2dd4bf', BLUE = '#6ea8ff', DIM = '#5b6478', W = '#eef2ff';
const FONT_FACES = `
@font-face{font-family:Inter;font-weight:800;src:url(${staticFile('fonts/inter-latin-800-normal.woff2')})}
@font-face{font-family:Inter;font-weight:600;src:url(${staticFile('fonts/inter-latin-600-normal.woff2')})}
@font-face{font-family:JB;font-weight:400;src:url(${staticFile('fonts/jetbrains-mono-latin-400-normal.woff2')})}
@font-face{font-family:JB;font-weight:700;src:url(${staticFile('fonts/jetbrains-mono-latin-700-normal.woff2')})}`;

const ROWS = [['1', 'Asha', 'Pune'], ['2', 'Ravi', 'Mumbai'], ['3', 'Meera', 'Pune'], ['4', 'Kabir', 'Delhi']];
const COLS = ['id', 'name', 'city'];
const CODE: Record<string, string> = {Pune: '0', Mumbai: '1', Delhi: '2'};

const ease = (frame: number, fps: number, at: number, dur = 0.7) =>
  interpolate(frame, [at * fps, (at + dur) * fps], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.65, 0, 0.35, 1)});
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

const Tex: React.FC<{tex: string}> = ({tex}) => (
  <span dangerouslySetInnerHTML={{__html: katex.renderToString(tex, {throwOnError: false})}} />
);

// ---- token layouts: one entry per value (row r, column c) -------------------------------
type Pos = {x: number; y: number; s: number};
const CH = 0.6; // JetBrains Mono advance ≈ 0.6em
const csvPos = (r: number, c: number): Pos => {
  const size = 50, y = 600 + r * 92;
  const before = ROWS[r].slice(0, c).reduce((n, v) => n + v.length + 1, 0);
  const line = ROWS[r].join(',').length;
  return {x: 540 - (line * size * CH) / 2 + before * size * CH, y, s: size};
};
const jsonPos = (r: number, c: number): Pos => {
  const size = 30, y = 600 + r * 92;
  const parts = ROWS[r].map((v, i) => `"${COLS[i]}":${i ? `"${v}"` : v}`);
  const line = `{${parts.join(', ')}}`.length;
  const before = 1 + parts.slice(0, c).reduce((n, p) => n + p.length + 2, 0) + COLS[c].length + 3;
  return {x: 540 - (line * size * CH) / 2 + before * size * CH, y, s: size};
};
const COLX = [215, 455, 735];
const parqPos = (r: number, c: number): Pos => ({x: COLX[c] - 60 + (c === 0 ? 17 : 0), y: 640 + r * 88, s: 44});

// Delta/Iceberg: the whole table shrinks into a "part-0.parquet" file card
const fileCard = (k: number) => ({x: lerp(0, 0, k), scale: lerp(1, 0.32, k)});

const Header: React.FC<{cues: Record<string, number>}> = ({cues}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps;
  const beats: [number, string][] = [
    [0, '\\text{CSV} \\rightarrow \\text{Iceberg}'],
    [cues.csv, '\\text{row} = v_1,\\, v_2,\\, v_3'],
    [cues.json, '\\text{row} = \\{\\, k_1{:}\\, v_1,\\; k_2{:}\\, v_2 \\,\\}'],
    [cues.parquet, '\\text{file} = \\text{col}_1 \\,\\|\\, \\text{col}_2 \\,\\|\\, \\text{col}_3'],
    [cues.delta, '\\text{table} = \\text{Parquet} + \\text{log}'],
    [cues.iceberg, '\\text{table} = \\text{Parquet} + \\text{metadata}'],
    [cues.callback, '\\text{Iceberg} \\supset \\text{your rows}'],
  ];
  const i = beats.filter(([at]) => t >= at).length - 1;
  const [at, tex] = beats[Math.max(0, i)];
  const k = ease(frame, fps, at, 0.45);
  if (t < cues.csv - 0.3) return null;
  return (
    <div style={{position: 'absolute', top: 290, width: '100%', textAlign: 'center', color: W, fontSize: 62, opacity: k * (1 - ease(frame, fps, cues.cta, 0.3)), translate: `0 ${(1 - k) * 18}px`}}>
      <Tex tex={tex} />
    </div>
  );
};

const Title: React.FC<{cues: Record<string, number>}> = ({cues}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const out = ease(frame, fps, cues.csv - 0.35, 0.35);
  return (
    <div style={{position: 'absolute', top: 150, left: 70, right: 70, textAlign: 'center', opacity: (ease(frame, fps, 0, 0.3)) * (1 - out)}}>
      <div style={{font: '800 74px Inter', color: W, letterSpacing: -2, lineHeight: 1.05}}>CSV <span style={{color: GOLD}}>→</span> Iceberg</div>
      <div style={{marginTop: 22, font: '600 40px Inter', color: '#aab3c8'}}>5 formats, each a small change to the one before</div>
    </div>
  );
};

const Rail: React.FC<{cues: Record<string, number>}> = ({cues}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps;
  const starts = [cues.csv, cues.json, cues.parquet, cues.delta, cues.iceberg];
  const labels = ['CSV', 'JSON', 'PARQUET', 'DELTA', 'ICEBERG'];
  // hook: a quick sweep through all five so something moves by ~1.5 s
  const sweep = t < cues.csv ? Math.floor(interpolate(t, [0.8, 2.6], [0, 5], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})) - 1 : -1;
  const cur = t < cues.csv ? sweep : starts.filter((s) => t >= s).length - 1;
  const done = t >= cues.callback;
  return (
    <div style={{position: 'absolute', top: 1265, width: '100%', display: 'flex', justifyContent: 'center', gap: 22, opacity: 1 - ease(frame, fps, cues.cta, 0.3)}}>
      {labels.map((l, i) => {
        const on = i === cur, past = done || (t >= cues.csv && i < cur);
        return (
          <div key={l} style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12}}>
            <div style={{width: 76, height: 76, borderRadius: 38, border: `3px solid ${on ? GOLD : past ? '#3b4a6b' : '#2a3245'}`, background: past ? '#1c2740' : on ? 'rgba(245,166,35,.12)' : 'transparent',
              display: 'flex', alignItems: 'center', justifyContent: 'center', font: '700 30px JB', color: on ? GOLD : past ? '#9fb0d0' : DIM, scale: on ? 1.14 : 1}}>{i + 1}</div>
            <div style={{font: '700 20px JB', letterSpacing: 1, color: on ? GOLD : past ? '#9fb0d0' : DIM}}>{l}</div>
          </div>
        );
      })}
    </div>
  );
};

const Captions: React.FC<{caps: Cap[]; cues: Record<string, number>}> = ({caps, cues}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps;
  if (t >= cues.cta) return null;
  const c = caps.find(([a, b]) => t >= a - 0.02 && t < b);
  if (!c) return null;
  return (
    <div style={{position: 'absolute', top: 1480, left: 60, right: 60, textAlign: 'center', font: '800 54px Inter', letterSpacing: -0.8}}>
      {c[2].map(([w, s, hl], i) => (
        <span key={i} style={{margin: '0 9px', color: t >= s ? (hl ? TEAL : '#fff') : 'rgba(255,255,255,.45)'}}>{w}</span>
      ))}
    </div>
  );
};

// ---- the stage: tokens + chrome for each format --------------------------------------
const Stage: React.FC<{cues: Record<string, number>}> = ({cues}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps;
  const kJson = ease(frame, fps, cues.json + 0.3, 0.9);
  const kPar = ease(frame, fps, cues.flip, 1.0);
  const kComp = ease(frame, fps, cues.compress, 0.6);
  const kRead = ease(frame, fps, cues.reads, 0.5);
  const kDelta = ease(frame, fps, cues.delta + 0.2, 0.8);
  const kIce = ease(frame, fps, cues.iceberg + 0.2, 0.8);
  const kBack = ease(frame, fps, cues.callback + 0.2, 1.0);
  const kCta = ease(frame, fps, cues.cta, 0.35);
  const typed = interpolate(t, [0.25, 1.4], [0, 12], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});

  // the table card position: center (formats 1–3) → left file in Delta → bottom-left file in Iceberg → center (callback)
  const cardScale = lerp(lerp(lerp(1, 0.34, kDelta), 0.3, kIce), 1, kBack);
  const cardX = lerp(lerp(lerp(0, -265, kDelta), -300, kIce), 0, kBack);
  const cardY = lerp(lerp(lerp(0, -60, kDelta), 330, kIce), 0, kBack);

  const tokens = ROWS.flatMap((row, r) => row.map((v, c) => {
    const a = csvPos(r, c), b = jsonPos(r, c), p = parqPos(r, c);
    // callback: back to the CSV layout
    let x = lerp(lerp(a.x, b.x, kJson), p.x, kPar), y = lerp(lerp(a.y, b.y, kJson), p.y, kPar), s = lerp(lerp(a.s, b.s, kJson), p.s, kPar);
    x = lerp(x, a.x, kBack); y = lerp(y, a.y, kBack); s = lerp(s, a.s, kBack);
    const isCity = c === 2;
    const txt = isCity && kComp > 0.5 && kBack < 0.5 ? CODE[v] : v;
    const dim = (c !== 2 ? kRead : 0) * (1 - kBack);
    const show = Math.min(1, Math.max(0, typed - (r * 3 + c)));
    return (
      <div key={`${r}${c}`} style={{position: 'absolute', left: x, top: y, font: `700 ${s}px JB`, color: isCity && kComp > 0.5 && kBack < 0.5 ? GOLD : W, opacity: show * (1 - dim * 0.75), whiteSpace: 'pre'}}>
        {c === 0 || kJson < 0.5 || kPar > 0.5 ? txt : `"${txt}"`.slice(kPar > 0.5 ? 1 : 0)}
      </div>
    );
  }));

  // commas (CSV) and keys/braces (JSON) as their own fading tokens
  const glue = ROWS.flatMap((row, r) => {
    const items: React.ReactNode[] = [];
    const csvA = 1 - Math.min(1, kJson * 3); const back = kBack;
    for (let c = 1; c < 3; c++) {
      const p = csvPos(r, c);
      items.push(<div key={`cm${r}${c}`} style={{position: 'absolute', left: p.x - 50 * CH, top: p.y, font: '700 50px JB', color: GOLD, opacity: Math.max(csvA, back) * Math.min(1, Math.max(0, typed - (r * 3 + c)))}}>,</div>);
    }
    const jA = Math.min(1, Math.max(0, (kJson - 0.75) * 4)) * (1 - Math.min(1, kPar * 3));
    for (let c = 0; c < 3; c++) {
      const p = jsonPos(r, c);
      const key = `${c ? ', ' : '{'}"${COLS[c]}":`;
      items.push(<div key={`k${r}${c}`} style={{position: 'absolute', left: p.x - key.length * 30 * CH, top: p.y, font: '700 30px JB', color: GOLD, opacity: jA, whiteSpace: 'pre'}}>{key}</div>);
    }
    const last = jsonPos(r, 2);
    items.push(<div key={`cb${r}`} style={{position: 'absolute', left: last.x + (ROWS[r][2].length + 2) * 30 * CH, top: last.y, font: '700 30px JB', color: GOLD, opacity: jA}}>{'}'}</div>);
    return items;
  });

  // Parquet column blocks behind the tokens
  const colBlocks = COLS.map((name, c) => {
    const read = c === 2 ? kRead : 0;
    return (
      <div key={name} style={{position: 'absolute', left: COLX[c] - 90, top: 560, width: c === 0 ? 120 : 220, height: 430, borderRadius: 22,
        border: `3px solid ${read > 0.5 && kBack < 0.5 ? TEAL : '#2b3550'}`, background: 'rgba(110,168,255,.05)', opacity: kPar * (1 - kDelta) * (1 - kBack) * (1 - (c !== 2 ? kRead * 0.6 : 0))}}>
        <div style={{position: 'absolute', top: -52, width: '100%', textAlign: 'center', font: '700 28px JB', color: c === 2 && kRead > 0.5 ? TEAL : BLUE}}>{name}</div>
      </div>
    );
  });

  const dictChip = (
    <div style={{position: 'absolute', left: 140, right: 140, top: 1040, textAlign: 'center', font: '700 30px JB', color: GOLD, opacity: kComp * (1 - kDelta)}}>
      dictionary: 0=Pune 1=Mumbai 2=Delhi
    </div>
  );
  const readChip = (
    <div style={{position: 'absolute', left: 0, right: 0, top: 1110, textAlign: 'center', font: '700 30px JB', color: TEAL, opacity: kRead * (1 - kDelta)}}>
      SELECT city … → reads 1 column of 3
    </div>
  );

  // Delta: _delta_log with commits
  const commits = ['00000.json', '00001.json', '00002.json'];
  const nCommit = t < cues.commit ? 0 : t < cues.versions ? 1 + Math.floor((t - cues.commit) / 0.8) : 3;
  const delta = (
    <div style={{position: 'absolute', left: 560, top: 560, width: 420, opacity: kDelta * (1 - kIce)}}>
      <div style={{font: '700 34px JB', color: BLUE, opacity: ease(frame, fps, cues.log, 0.4)}}>_delta_log/</div>
      {commits.map((c, i) => (
        <div key={c} style={{marginTop: 18, padding: '18px 22px', borderRadius: 14, background: '#111a2e', border: `2px solid ${i < nCommit ? GOLD : '#263049'}`,
          font: '700 30px JB', color: i < nCommit ? W : DIM, opacity: i < Math.min(3, nCommit) ? 1 : 0.25, translate: `0 ${i < nCommit ? 0 : 20}px`}}>
          {c} <span style={{color: GOLD}}>v{i}</span>
        </div>
      ))}
    </div>
  );
  const fileLabel = (
    <div style={{position: 'absolute', left: 130, top: 830, width: 260, textAlign: 'center', font: '700 26px JB', color: '#aab3c8',
      opacity: kDelta * (1 - kIce)}}>part-0.parquet</div>
  );

  // Iceberg: metadata tree
  const node = (label: string, sub: string, x: number, y: number, show: number, col = BLUE, skip = 0, w = 340) => (
    <div style={{position: 'absolute', left: x - w / 2, top: y, width: w, padding: '16px 0', borderRadius: 16, textAlign: 'center', background: '#0f1729',
      border: `3px solid ${skip > 0.5 ? RED : col}`, opacity: show * (1 - skip * 0.55), scale: lerp(0.9, 1, show)}}>
      <div style={{font: '700 30px JB', color: W}}>{label}</div>
      <div style={{font: '600 22px JB', color: skip > 0.5 ? RED : '#8f9bb5', marginTop: 4}}>{skip > 0.5 ? 'skipped' : sub}</div>
    </div>
  );
  const sSnap = ease(frame, fps, cues.tree, 0.5) * kIce * (1 - kBack);
  const sMan = ease(frame, fps, cues.manif - 0.1, 0.5) * kIce * (1 - kBack);
  const sFiles = ease(frame, fps, cues.files - 0.1, 0.5) * kIce * (1 - kBack);
  const sSkip = ease(frame, fps, cues.skip + 0.2, 0.5);
  const line = (x1: number, y1: number, x2: number, y2: number, o: number) => (
    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#33405e" strokeWidth={4} opacity={o} />
  );
  const iceberg = (
    <>
      <svg width={1080} height={1920} style={{position: 'absolute'}}>
        {line(540, 600, 540, 660, sMan)}{line(540, 760, 330, 820, sMan)}{line(540, 760, 750, 820, sMan)}
        {line(330, 920, 240, 1000, sFiles)}{line(330, 920, 540, 1000, sFiles)}{line(750, 920, 840, 1000, sFiles)}
      </svg>
      {node('metadata.json', 'snapshot S2', 540, 500, sSnap, GOLD)}
      {node('manifest list', 'S2', 540, 660, sMan)}
      {node('manifest A', 'ids 1–4', 330, 820, sMan)}
      {node('manifest B', 'ids 5–9', 750, 820, sMan)}
      <div style={{position: 'absolute', left: 0, right: 0, top: 440, textAlign: 'center', font: '700 30px JB', color: TEAL, opacity: sSkip * (1 - kBack)}}>WHERE id = 7</div>
      {node('file 1', 'ids 1–2', 240, 1000, sFiles, BLUE, sSkip, 260)}
      {node('file 2', 'ids 3–4', 540, 1000, sFiles, BLUE, sSkip, 260)}
      {node('file 3', 'ids 5–9', 840, 1000, sFiles, TEAL, 0, 260)}
    </>
  );

  return (
    <AbsoluteFill style={{opacity: 1 - kCta}}>
      {colBlocks}
      <div style={{position: 'absolute', inset: 0, translate: `${cardX}px ${cardY}px`, scale: cardScale, transformOrigin: '540px 760px', opacity: 1 - kIce * (1 - kBack)}}>
        {glue}
        {tokens}
      </div>
      <div style={{position: 'absolute', left: 110, top: 600, width: 300, height: 215, borderRadius: 20, border: '3px solid #2b3550', background: 'rgba(110,168,255,.05)',
        opacity: kDelta * (1 - kIce)}} />
      {fileLabel}
      {dictChip}
      {readChip}
      {delta}
      {iceberg}
    </AbsoluteFill>
  );
};

const Cta: React.FC<{cues: Record<string, number>}> = ({cues}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const k = ease(frame, fps, cues.cta, 0.4);
  const pack = ease(frame, fps, cues.pack, 0.4);
  return (
    <div style={{position: 'absolute', top: 640, width: '100%', textAlign: 'center', opacity: k}}>
      <div style={{font: '600 46px Inter', color: '#9ca3af'}}>Comment</div>
      <div style={{display: 'inline-block', marginTop: 24, padding: '30px 70px', borderRadius: 44, background: '#0050FF', font: '800 120px Inter', letterSpacing: -3, color: '#fff',
        scale: interpolate(frame, [cues.cta * fps, (cues.cta + 0.5) * fps], [0.7, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.spring({damping: 12})})}}>ICEBERG</div>
      <div style={{marginTop: 30, font: '600 38px Inter', color: '#9ca3af', opacity: pack}}>for my Iceberg pack</div>
      <div style={{marginTop: 70, font: '600 34px Inter', color: '#6b7489', opacity: pack}}>Save this · send it to someone learning data engineering</div>
    </div>
  );
};

const Callback: React.FC<{cues: Record<string, number>}> = ({cues}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const k = ease(frame, fps, cues.rows, 0.4) * (1 - ease(frame, fps, cues.cta, 0.3));
  return <div style={{position: 'absolute', top: 1040, width: '100%', textAlign: 'center', font: '800 52px Inter', color: GOLD, opacity: k}}>same rows, stored smarter</div>;
};

export const FormatChain: React.FC<ChainProps> = ({cues, caps}) => (
  <AbsoluteFill style={{background: `radial-gradient(1200px 1000px at 50% 35%, #0c1222, ${BG} 70%)`}}>
    <style>{FONT_FACES}</style>
    <Title cues={cues} />
    <Header cues={cues} />
    <Stage cues={cues} />
    <Callback cues={cues} />
    <Rail cues={cues} />
    <Captions caps={caps} cues={cues} />
    <Cta cues={cues} />
    <div style={{position: 'absolute', bottom: 90, width: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, font: '600 28px Inter', color: '#b9bec8'}}>
      <i style={{width: 24, height: 24, borderRadius: 6, background: '#0050FF', rotate: '45deg', display: 'inline-block'}} />Datavidhya
    </div>
  </AbsoluteFill>
);
