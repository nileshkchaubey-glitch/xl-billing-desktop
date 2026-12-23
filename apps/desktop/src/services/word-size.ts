import { invoke, isTauri } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { currentMonitor, getCurrentWindow } from '@tauri-apps/api/window';
import type { WordSize, WordSizeService } from '../../../../packages/contracts';
import { wordZoom } from '../lib/wordSize';

const sizes: WordSize[] = ['SMALL', 'NORMAL', 'BIG'];
let size: WordSize = 'NORMAL';
let zoom = 1;
let textSize = 1;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function setZoom(value: number) {
  await getCurrentWebview().setZoom(value);
  zoom = value;
}

async function fit() {
  const monitor = await currentMonitor();
  if (!monitor) return;
  const displayScale = monitor.scaleFactor;
  textSize = devicePixelRatio / displayScale / zoom;
  const next = wordZoom(
    { displayScale, textSize, dots: monitor.size.width },
    size,
  );
  // devicePixelRatio has small steps of its own, so 1% is not a change.
  if (Math.abs(next - zoom) > 0.01) await setZoom(next);
}

/** After a reload the web view still has its zoom; it goes back a moment later. */
async function clearZoom() {
  const before = devicePixelRatio;
  await setZoom(1);
  const [page] = performance.getEntriesByType('navigation');
  if ((page as PerformanceNavigationTiming | undefined)?.type !== 'reload')
    return;
  for (let step = 0; step < 15 && devicePixelRatio === before; step++)
    await wait(20);
}

/** Before the first picture. A screen that cannot be read stays as it is. */
async function start() {
  // Another screen, display scale or text size, now or later.
  let later: ReturnType<typeof setTimeout> | undefined;
  const again = () => {
    clearTimeout(later);
    later = setTimeout(() => void fit().catch(() => undefined), 400);
  };
  window.addEventListener('resize', again);
  void getCurrentWindow()
    .onMoved(again)
    .catch(() => undefined);
  const saved = await invoke<string | null>('get_word_size').catch(() => null);
  size = sizes.find((name) => name === saved) ?? 'NORMAL';
  try {
    await clearZoom();
    await fit();
  } catch {
    // The app works at any size.
  }
}

/** The size of words and buttons on this PC (#207); only in the desktop app. */
export const nativeWordSize: WordSizeService | undefined = isTauri()
  ? {
      start: () => Promise.race([start(), wait(800)]).then(() => undefined),
      current: () => size,
      async save(value) {
        await invoke('save_word_size', { size: value });
        size = value;
        // The size is saved; a screen that cannot be read now gets it later.
        await fit().catch(() => undefined);
      },
    }
  : undefined;
