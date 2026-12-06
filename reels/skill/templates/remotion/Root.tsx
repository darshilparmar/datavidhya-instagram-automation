import React from 'react';
import {Composition} from 'remotion';
import {MathExplainer} from './MathExplainer';
import {EngineReel, calculateEngineReel, EngineReelProps} from './EngineReel';
import props from '../public/props.json';
export const Root: React.FC = () => (
  <>
    <Composition id="MathExplainer" component={MathExplainer} durationInFrames={240} fps={30} width={1080} height={1920} />
    <Composition id="EngineReel" component={EngineReel} durationInFrames={300} fps={30} width={1080} height={1920}
      defaultProps={{audio: 'vo.m4a', cues: (props as any).cues, words: (props as any).words, keywords: ['join', 'five', 'two', 'null']} as EngineReelProps}
      calculateMetadata={calculateEngineReel} />
  </>
);
