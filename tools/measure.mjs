// Measure real asset byte sizes and Fast 4G load timings via Playwright CDP, then write proof.json.
// Usage: node tools/measure.mjs [http://localhost:5173]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { MANIFEST } from '../src/config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = process.argv[2] || 'http://localhost:5173';
const OUT_FILE = path.join(ROOT, 'proof.json');

const require = createRequire(import.meta.url);
async function loadPlaywright() {
  for (const id of ['playwright', 'playwright-core']) {
    try { return await import(id); } catch (_) {}
  }
  const fallback = '/data/home/.gemini/antigravity-cli/brain/34e72782-18eb-42c1-b22b-c2170a12f8ff/scratch/pw/node_modules/playwright-core';
  if (fs.existsSync(fallback)) return require(fallback);
  throw new Error('Could not resolve playwright or playwright-core.');
}

const statBytes = (rel) => {
  const full = path.join(ROOT, rel.replace(/^\.\//, ''));
  return fs.existsSync(full) ? fs.statSync(full).size : null;
};

const { chromium } = await loadPlaywright();
const executablePath = fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined;

const sizes = {
  originalBytes: statBytes('assets/source/car-original.glb'),
  posterAvifBytes: statBytes(MANIFEST.posterAvif),
  posterWebpBytes: statBytes(MANIFEST.posterWebp),
  proxyBytes: statBytes(MANIFEST.proxy),
  fullDesktopBytes: statBytes(MANIFEST.fullDesktop),
  fullMobileBytes: statBytes(MANIFEST.fullMobile)
};

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--no-sandbox'
  ]
});

try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 60,
    downloadThroughput: (9 * 1_000_000) / 8,
    uploadThroughput: (1.5 * 1_000_000) / 8
  });

  const t0 = Date.now();
  await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  const proxyReadyMs = Date.now() - t0;

  await page.waitForFunction(() => window.__fullReady === true, null, { timeout: 180000 });
  const fullReadyMs = Date.now() - t0;

  const perf = await page.evaluate(() => {
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    const resources = performance.getEntriesByType('resource').map((r) => ({
      name: r.name,
      endMs: Math.round(r.responseEnd),
      transferBytes: r.transferSize || 0
    }));
    const posterRes = resources.find((r) => r.name.includes('poster.avif') || r.name.includes('poster.webp'));
    const proxyRes = resources.find((r) => r.name.includes('car-lo.'));
    const fullRes = resources.find((r) => r.name.includes('car-hi.'));
    let gpu = '';
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (gl) {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : String(gl.getParameter(gl.RENDERER) || '');
      }
    } catch (_) {}
    return {
      fcpMs: fcp ? Math.round(fcp.startTime) : null,
      posterEndMs: posterRes ? posterRes.endMs : null,
      proxyEndMs: proxyRes ? proxyRes.endMs : null,
      fullEndMs: fullRes ? fullRes.endMs : null,
      gpu
    };
  });

  const isSoftware = /swiftshader|llvmpipe|software/i.test(perf.gpu);
  let fps = null;
  let fpsNote = 'Omitted: no physical GPU on measurement host (software renderer).';
  if (!isSoftware && perf.gpu) {
    fps = await page.evaluate(() => new Promise((resolve) => {
      const samples = [];
      let prev = performance.now();
      const start = prev;
      function tick(now) {
        const dt = now - prev;
        prev = now;
        if (dt > 0 && dt < 200) samples.push(1000 / dt);
        if (now - start >= 2000) {
          samples.sort((a, b) => a - b);
          resolve(samples.length ? Math.round(samples[Math.floor(samples.length / 2)]) : null);
        } else {
          requestAnimationFrame(tick);
        }
      }
      requestAnimationFrame(tick);
    }));
    fpsNote = fps !== null ? 'Median rAF FPS over 2 s after full model swap.' : 'Unable to sample FPS.';
  }

  const proof = {
    measuredAt: new Date().toISOString().slice(0, 10),
    viewport: '1440x900 @ 1x',
    device: `${os.platform()} ${os.arch()}, ${os.cpus().length} vCPU, ${Math.round(os.totalmem() / 1e9)} GB RAM, Chromium ${browser.version()}`,
    network: 'Fast 4G (9 Mbps down / 1.5 Mbps up / 60 ms RTT, cache disabled, CDP)',
    gpuRenderer: perf.gpu || 'Unknown',
    isSoftwareRenderer: isSoftware,
    sizes,
    timings: {
      fcpMs: perf.fcpMs,
      posterEndMs: perf.posterEndMs,
      proxyDownloadMs: perf.proxyEndMs,
      firstInteractiveMs: proxyReadyMs,
      fullDownloadMs: perf.fullEndMs,
      fullReadyMs
    },
    fps,
    fpsNote
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(proof, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${OUT_FILE}`);
  console.log(JSON.stringify(proof, null, 2));
} finally {
  await browser.close();
}
