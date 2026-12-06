// Template: "math explainer" look (seen in @datasciencebrain / @graduate_ml, Dec 2026):
// near-black navy, one LaTeX formula as the header that changes each beat, thin axes,
// white data points, one gold line, red residuals, a bottom "chapter rail" of icons as the tracker.
import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig, Easing} from 'remotion';
import katex from 'katex';
import 'katex/dist/katex.min.css';

const BG = '#06080f', GOLD = '#f5a623', RED = '#e5484d', DIM = '#9aa3b5';
const rnd = (i: number) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };
const PTS = Array.from({length: 90}, (_, i) => { const x = rnd(i) ; return {x, y: Math.min(1, Math.max(0, 0.15 + 0.7 * x + (rnd(i + 99) - 0.5) * 0.35))}; });

const Tex: React.FC<{tex: string; size: number}> = ({tex, size}) => (
  <div style={{fontSize: size, color: '#fff'}} dangerouslySetInnerHTML={{__html: katex.renderToString(tex, {throwOnError: false})}} />
);

export const MathExplainer: React.FC = () => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const beats = [{at: 0, tex: '\\text{rows scanned} = \\sum_i \\text{size}(f_i)'}, {at: 90, tex: '\\hat{y} = wx + b'}, {at: 160, tex: 'L = \\sum_i (\\hat{y}_i - y_i)^2'}];
  const beat = [...beats].reverse().find((b) => f >= b.at)!;
  const texIn = spring({frame: f - beat.at, fps, config: {damping: 200}});
  // plot box
  const X0 = 140, Y0 = 520, W = 800, H = 700;
  const ptIn = (i: number) => interpolate(f, [5 + i * 0.6, 15 + i * 0.6], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const fit = interpolate(f, [90, 150], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic)});
  const slope = interpolate(fit, [0, 1], [0.05, 0.7]), icpt = interpolate(fit, [0, 1], [0.5, 0.15]);
  const res = interpolate(f, [160, 190], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const sx = (x: number) => X0 + x * W, sy = (y: number) => Y0 + H - y * H;
  const chapter = f < 90 ? 0 : f < 160 ? 1 : 2;
  return (
    <AbsoluteFill style={{background: BG, fontFamily: 'serif'}}>
      <div style={{position: 'absolute', top: 260, width: '100%', display: 'flex', justifyContent: 'center', opacity: texIn, transform: `translateY(${(1 - texIn) * 20}px)`}}>
        <Tex tex={beat.tex} size={64} />
      </div>
      <svg width={1080} height={1920} style={{position: 'absolute'}}>
        <line x1={X0} y1={Y0} x2={X0} y2={Y0 + H} stroke={DIM} strokeWidth={2} />
        <line x1={X0} y1={Y0 + H} x2={X0 + W} y2={Y0 + H} stroke={DIM} strokeWidth={2} />
        {PTS.map((p, i) => {
          const ly = icpt + slope * p.x;
          return (
            <g key={i}>
              {res > 0 && <line x1={sx(p.x)} y1={sy(p.y)} x2={sx(p.x)} y2={sy(p.y + (ly - p.y) * res)} stroke={RED} strokeWidth={3} opacity={0.8} />}
              <circle cx={sx(p.x)} cy={sy(p.y)} r={9 * ptIn(i)} fill="#f2f4f8" />
            </g>
          );
        })}
        {fit > 0 && <line x1={sx(0)} y1={sy(icpt)} x2={sx(1)} y2={sy(icpt + slope)} stroke={GOLD} strokeWidth={8} strokeLinecap="round" />}
      </svg>
      <div style={{position: 'absolute', bottom: 260, width: '100%', display: 'flex', justifyContent: 'center', gap: 26}}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} style={{width: 84, height: 84, borderRadius: 42, border: `3px solid ${i === chapter ? '#fff' : '#3a4256'}`, background: i < chapter ? '#24324f' : 'transparent', transform: `scale(${i === chapter ? 1.15 : 1})`}} />
        ))}
      </div>
    </AbsoluteFill>
  );
};
