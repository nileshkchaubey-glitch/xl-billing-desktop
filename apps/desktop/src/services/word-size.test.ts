import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  invoke: vi.fn(),
  setZoom: vi.fn(),
  monitor: vi.fn(),
  onMoved: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => true,
  invoke: native.invoke,
}));
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({ setZoom: native.setZoom }),
}));
vi.mock('@tauri-apps/api/window', () => ({
  currentMonitor: native.monitor,
  getCurrentWindow: () => ({ onMoved: native.onMoved }),
}));

let windowsText = 1.29;
let saved: string | null = null;
const listen = vi.spyOn(window, 'addEventListener');

beforeEach(() => {
  vi.resetModules();
  windowsText = 1.29;
  saved = null;
  let zoom = 1;
  native.invoke.mockImplementation(async (name: string, args) => {
    if (name === 'save_word_size') saved = args.size;
    return name === 'get_word_size' ? saved : undefined;
  });
  native.setZoom.mockImplementation(async (value: number) => {
    zoom = value;
  });
  native.monitor.mockResolvedValue({
    scaleFactor: 1,
    size: { width: 1920, height: 1080 },
  });
  native.onMoved.mockResolvedValue(() => undefined);
  Object.defineProperty(window, 'devicePixelRatio', {
    configurable: true,
    get: () => windowsText * zoom,
  });
});
afterEach(() => {
  // One window has one app; the next test starts its own.
  for (const [name, listener] of listen.mock.calls)
    window.removeEventListener(name, listener);
  vi.clearAllMocks();
});

const load = async () => (await import('./word-size')).nativeWordSize!;

it('fits before the first picture and keeps a chosen size', async () => {
  const service = await load();
  await service.start();
  // 129% text size: 1.29 x 0.853 = 1.1.
  expect(native.setZoom.mock.calls).toEqual([[1], [0.853]]);
  expect(service.current()).toBe('NORMAL');

  await service.save('BIG');
  expect(saved).toBe('BIG');
  expect(native.setZoom).toHaveBeenLastCalledWith(0.981);

  // The next start of the app.
  vi.resetModules();
  const next = await load();
  await next.start();
  expect(next.current()).toBe('BIG');
  expect(native.setZoom).toHaveBeenLastCalledWith(0.981);
});

it('fits again when Windows changes, once for many events', async () => {
  const service = await load();
  await service.start();
  native.setZoom.mockClear();
  windowsText = 1;
  for (let index = 0; index < 5; index++)
    window.dispatchEvent(new Event('resize'));
  await vi.waitFor(() => expect(native.setZoom).toHaveBeenCalledWith(1));
  expect(native.setZoom).toHaveBeenCalledOnce();
  // Nothing changed: no new zoom.
  window.dispatchEvent(new Event('resize'));
  await new Promise((done) => setTimeout(done, 500));
  expect(native.setZoom).toHaveBeenCalledOnce();
});

it('opens the app also when the screen cannot be read', async () => {
  native.monitor.mockRejectedValue(new Error('no screen'));
  const service = await load();
  await expect(service.start()).resolves.toBeUndefined();
  expect(service.current()).toBe('NORMAL');
  // The screen is back a little later.
  native.monitor.mockResolvedValue({
    scaleFactor: 1,
    size: { width: 1920, height: 1080 },
  });
  window.dispatchEvent(new Event('resize'));
  await vi.waitFor(() => expect(native.setZoom).toHaveBeenCalledWith(0.853));
});

it('fits also when the saved size cannot be read', async () => {
  native.invoke.mockRejectedValue('no file');
  const service = await load();
  await service.start();
  expect(native.setZoom).toHaveBeenLastCalledWith(0.853);
});

it('says saved when only the zoom has to wait', async () => {
  const service = await load();
  await service.start();
  native.monitor.mockRejectedValue(new Error('no screen'));
  await expect(service.save('BIG')).resolves.toBeUndefined();
  expect(service.current()).toBe('BIG');
});

it('keeps the old size when the new one cannot be saved', async () => {
  const service = await load();
  await service.start();
  native.invoke.mockRejectedValue('The size could not be saved on this PC.');
  await expect(service.save('SMALL')).rejects.toBeTruthy();
  expect(service.current()).toBe('NORMAL');
});
