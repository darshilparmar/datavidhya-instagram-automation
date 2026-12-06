import {bundle} from '@remotion/bundler';
import {renderMedia, renderStill, selectComposition} from '@remotion/renderer';
const browserExecutable = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
const serveUrl = await bundle({entryPoint: './src/index.ts'});
const composition = await selectComposition({serveUrl, id: 'EngineReel', browserExecutable});
console.log('duration', composition.durationInFrames);
await renderStill({composition, serveUrl, output: 'out/engine_still.png', frame: 9 * 30, browserExecutable});
await renderMedia({composition, serveUrl, codec: 'h264', outputLocation: 'out/engine.mp4', browserExecutable, concurrency: 2});
