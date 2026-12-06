import React from 'react';
import {Composition} from 'remotion';
import {MathExplainer} from './MathExplainer';
export const Root: React.FC = () => (
  <Composition id="MathExplainer" component={MathExplainer} durationInFrames={240} fps={30} width={1080} height={1920} />
);
