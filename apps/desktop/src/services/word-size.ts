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

/** Before the first picture. A screen that cannot be read stays as it is. */
async function start() {
  try {
    const saved = await invoke<string | null>('get_word_size');
    size = sizes.find((name) => name === saved) ?? 'NORMAL';
    // After a reload the web view still has its zoom.
    await setZoom(1);
    await wait(30);
    await fit();
    // Another screen, display scale or text size.
    let later: ReturnType<typeof setTimeout> | undefined;
    const again = () => {
      clearTimeout(later);
      later = setTimeout(() => void fit().catch(() => undefined), 400);
    };
    window.addEventListener('resize', again);
    await getCurrentWindow().onMoved(again);
  } catch {
    // The app works at any size.
  }
}

/** The size of words and buttons on this PC (#207); only in the desktop app. */
export const nativeWordSize: WordSizeService | undefined = isTauri()
  ? {
      start: () => Promise.race([start(), wait(1500)]).then(() => undefined),
      current: () => size,
      async save(value) {
        await invoke('save_word_size', { size: value });
        size = value;
        await fit();
      },
    }
  : undefined;
