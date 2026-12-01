import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const result = await build({
  absWorkingDir: root,
  entryPoints: ['scripts/playable-game.ts'],
  bundle: true,
  write: false,
  platform: 'browser',
  target: 'es2020',
  format: 'iife',
  globalName: 'ClassroomGame',
  plugins: [
    {
      name: 'browser-platform',
      setup(builder) {
        builder.onResolve({ filter: /^(cc|node:crypto)$/ }, (args) => ({
          path: args.path,
          namespace: 'browser-platform',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'browser-platform' }, (args) => ({
          contents:
            args.path === 'cc'
              ? 'export const sys={isNative:false};export const native={};'
              : `export function randomUUID(){if(crypto.randomUUID)return crypto.randomUUID();const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const s=Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");return [s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join("-");}`,
        }));
      },
    },
  ],
});
process.stdout.write(result.outputFiles[0].text);
