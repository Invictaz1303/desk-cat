// Detects whether the foreground window is a fullscreen app (game, video, slideshow)
// by asking user32 directly via koffi (prebuilt FFI, no compiler needed).
// Windows only; elsewhere it always reports false.

let check = () => false;

if (process.platform === 'win32') {
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    const RECT = koffi.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
    const MONITORINFO = koffi.struct('MONITORINFO', { cbSize: 'uint32', rcMonitor: RECT, rcWork: RECT, dwFlags: 'uint32' });

    const GetForegroundWindow = user32.func('void* __stdcall GetForegroundWindow()');
    const GetWindowRect = user32.func('bool __stdcall GetWindowRect(void* hWnd, _Out_ RECT* rect)');
    const GetClassNameW = user32.func('int __stdcall GetClassNameW(void* hWnd, _Out_ uint8_t* buf, int maxCount)');
    const MonitorFromWindow = user32.func('void* __stdcall MonitorFromWindow(void* hWnd, uint32_t flags)');
    const GetMonitorInfoW = user32.func('bool __stdcall GetMonitorInfoW(void* hMonitor, _Inout_ MONITORINFO* info)');

    // the desktop and the taskbar cover the whole screen too, but they aren't "an app in fullscreen"
    const IGNORE = new Set(['Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd']);
    const MONITOR_DEFAULTTONEAREST = 2;

    check = () => {
      const hwnd = GetForegroundWindow();
      if (!hwnd) return false;
      const buf = Buffer.alloc(512);
      const n = GetClassNameW(hwnd, buf, 256);
      if (IGNORE.has(buf.toString('utf16le', 0, n * 2))) return false;

      const r = {};
      if (!GetWindowRect(hwnd, r)) return false;
      const mon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
      const info = { cbSize: koffi.sizeof(MONITORINFO), rcMonitor: {}, rcWork: {}, dwFlags: 0 };
      if (!mon || !GetMonitorInfoW(mon, info)) return false;
      const m = info.rcMonitor;
      return r.left <= m.left && r.top <= m.top && r.right >= m.right && r.bottom >= m.bottom;
    };
  } catch (err) {
    console.warn('fullscreen detection unavailable:', err.message);
  }
}

module.exports = { isForegroundFullscreen: () => { try { return check(); } catch { return false; } } };
