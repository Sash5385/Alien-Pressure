import { execSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
let hash = 'dev';
try { hash = execSync('git describe --always --dirty', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* вне git */ }

/** Service worker для PWA: кешує всю гру після першого запуску, щоб працювала без інтернету.
 *  Назва кешу містить версію й хеш збірки — нова збірка = новий кеш, старий видаляється. */
function sw(): Plugin {
  const files = (dir: string): string[] => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });
  return {
    name: 'ap-sw', apply: 'build',
    generateBundle(_, bundle) {
      const pub = files('public').map(p => relative('public', p).split('\\').join('/')).filter(p => !/(^|\/)(CREDITS|LICENSE)\.txt$/.test(p));
      const list = ['./', ...Object.keys(bundle), ...pub].map(f => (f === './' ? f : './' + f));
      const src = readFileSync('src/sw.js', 'utf8').replace('__CACHE__', `ap-${pkg.version}-${hash}`).replace('__FILES__', JSON.stringify(list));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: src });
    },
  };
}

export default defineConfig({
  plugins: [react(), sw()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD__: JSON.stringify(`${hash} · ${new Date().toISOString().slice(0, 10)}`),
  },
});
