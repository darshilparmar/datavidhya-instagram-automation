import {bundle} from '@remotion/bundler';
import {renderMedia, renderStill, selectComposition} from '@remotion/renderer';
const browserExecutable = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
const serveUrl = await bundle({entryPoint: './src/index.ts'});
const composition = await selectComposition({serveUrl, id: 'MathExplainer', browserExecutable});
for (const f of [40, 130, 200]) await renderStill({composition, serveUrl, output: `out/still_${f}.png`, frame: f, browserExecutable});
const t = Date.now();
await renderMedia({composition, serveUrl, codec: 'h264', outputLocation: 'out/test.mp4', browserExecutable, concurrency: 2});
console.log('rendered', composition.durationInFrames, 'frames in', (Date.now() - t) / 1000, 's');
