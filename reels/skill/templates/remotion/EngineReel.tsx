// Bridge: our engine (engine/prep_vo.py + build_single.py) owns the audio; Remotion owns the visuals.
// Props come from a reel folder: the mixed/tightened VO, cue times (seconds) and word timings.
// Captions follow our rule: small, 2–4 words, current word highlighted; keywords can get the
// Figma-style selection box (L15).
import React from 'react';
import {AbsoluteFill, CalculateMetadataFunction, Easing, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {Audio} from '@remotion/media';

type Word = [string, number, number, boolean?];
export type EngineReelProps = {audio: string; cues: Record<string, number>; words: Word[]; keywords?: string[]};

export const calculateEngineReel: CalculateMetadataFunction<EngineReelProps> = ({props}) => {
  const last = props.words.length ? props.words[props.words.length - 1][2] : 5;
  const end = props.cues.end ?? last + 1;
  return {durationInFrames: Math.ceil(end * 30), fps: 30};
};

const chunks = (words: Word[], max = 3) => {
  const out: Word[][] = []; let cur: Word[] = [];
  for (const w of words) { cur.push(w); if (cur.length >= max || /[.,?!:]$/.test(w[0])) { out.push(cur); cur = []; } }
  if (cur.length) out.push(cur);
  return out;
};

const Captions: React.FC<{words: Word[]; keywords: string[]}> = ({words, keywords}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps;
  const cs = chunks(words);
  const c = cs.find((ch, i) => t >= ch[0][1] - 0.02 && t < (cs[i + 1]?.[0][1] ?? ch[ch.length - 1][2] + 0.4));
  if (!c) return null;
  return (
    <div style={{position: 'absolute', top: 1500, width: '100%', textAlign: 'center', font: '800 54px Inter, sans-serif'}}>
      {c.map(([w, s], i) => {
        const on = t >= s;
        const key = keywords.includes(w.replace(/[.,?!:]/g, '').toLowerCase());
        return (
          <span key={i} style={{margin: '0 10px', position: 'relative', color: on ? (key ? '#fff' : '#fff') : 'rgba(255,255,255,.45)'}}>
            {w}
            {key && on && (
              <span style={{position: 'absolute', inset: '-6px -12px', border: '3px solid #4f8cff', borderRadius: 4,
                opacity: interpolate(frame, [s * fps, s * fps + 0.15 * fps], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}}>
                {[[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => (
                  <i key={`${x}${y}`} style={{position: 'absolute', width: 12, height: 12, background: '#fff', border: '3px solid #4f8cff', borderRadius: 3, left: x ? undefined : -8, right: x ? -8 : undefined, top: y ? undefined : -8, bottom: y ? -8 : undefined}} />
                ))}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
};

const Beat: React.FC<{cues: Record<string, number>}> = ({cues}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const names = Object.entries(cues).filter(([, v]) => frame / fps >= v).map(([k]) => k);
  const now = names[names.length - 1] ?? '—';
  const at = (cues[now] ?? 0) * fps;
  return (
    <div style={{position: 'absolute', top: 700, width: '100%', textAlign: 'center', color: '#f5a623', font: '900 120px Inter, sans-serif',
      scale: interpolate(frame, [at, at + 0.35 * fps], [0.8, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.spring({damping: 200})})}}>
      {now}
    </div>
  );
};

export const EngineReel: React.FC<EngineReelProps> = ({audio, cues, words, keywords = []}) => (
  <AbsoluteFill style={{background: '#06080f'}}>
    <Audio src={staticFile(audio)} />
    <Beat cues={cues} />
    <Captions words={words} keywords={keywords} />
  </AbsoluteFill>
);
