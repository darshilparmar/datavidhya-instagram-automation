import React from 'react';
import {Composition} from 'remotion';
import {FormatChain} from './FormatChain';
// Every reel composition takes {cues, caps} as inputProps from engine/build_remotion.py; duration comes from props.
export const Root: React.FC = () => (
  <>
    <Composition id="FormatChain" component={FormatChain as any} width={1080} height={1920} fps={30} durationInFrames={300}
      defaultProps={{cues: {csv: 6.4, json: 11.2, flip: 18.3, compress: 20.3, reads: 22.9, parquet: 17.3, delta: 25.6, log: 28.1, commit: 29, versions: 31.4, iceberg: 33.3, snap: 37.5, manif: 38.3, files: 39.3, skip: 40.3, callback: 43.4, rows: 44.6, cta: 47.4, pack: 49, end: 50.6}, caps: []}}
      calculateMetadata={({props}: any) => ({durationInFrames: Math.ceil(((props.cues?.end ?? 10)) * 30)})} />
  </>
);
