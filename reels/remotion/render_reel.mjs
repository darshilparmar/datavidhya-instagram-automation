// node render_reel.mjs <CompositionId> <props.json> <out.mp4> [stills: comma-separated seconds] — video only (audio is muxed by the engine)
import {bundle} from '@remotion/bundler';
import {renderMedia, renderStill, selectComposition} from '@remotion/renderer';
import fs from 'node:fs';
import os from 'node:os';
const [id, propsPath, out, stills] = process.argv.slice(2);
const inputProps = JSON.parse(fs.readFileSync(propsPath, 'utf8'));
const browserExecutable = process.env.REMOTION_CHROME || '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
const serveUrl = await bundle({entryPoint: new URL('./src/index.ts', import.meta.url).pathname, publicDir: new URL('./public', import.meta.url).pathname});
const composition = await selectComposition({serveUrl, id, inputProps, browserExecutable});
if (stills) {
  for (const s of stills.split(',')) await renderStill({composition, serveUrl, inputProps, frame: Math.min(composition.durationInFrames - 1, Math.round(parseFloat(s) * composition.fps)), output: `${out}_${s}.png`, browserExecutable});
} else {
  await renderMedia({composition, serveUrl, inputProps, codec: 'h264', muted: true, outputLocation: out, browserExecutable, concurrency: Math.max(1, Math.min(4, os.cpus().length)), crf: 18});
}
console.log('done', id, composition.durationInFrames, 'frames');
