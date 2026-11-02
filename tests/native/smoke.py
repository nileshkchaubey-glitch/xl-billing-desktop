"""Linux/X11 synthetic native smoke. Run through run-smoke.sh, never on owner data."""
import ctypes
import ctypes.util
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import time

profile = Path(os.environ['XL_NATIVE_PROFILE_DIR'])
database = profile / 'data/in.xlbilling.desktop.preview/xl-billing-test-profile.sqlite3'
expected = 'xl native synthetic'
x11 = ctypes.CDLL(ctypes.util.find_library('X11'))
xtst = ctypes.CDLL(ctypes.util.find_library('Xtst'))
x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XStringToKeysym.argtypes = [ctypes.c_char_p]
x11.XStringToKeysym.restype = ctypes.c_ulong
x11.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
x11.XKeysymToKeycode.restype = ctypes.c_uint
x11.XSetInputFocus.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_ulong]
x11.XFlush.argtypes = [ctypes.c_void_p]
xtst.XTestFakeKeyEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
display = x11.XOpenDisplay(None)
if not display:
    raise RuntimeError('No X11 display; use the Xvfb smoke runner')

def connect():
    return sqlite3.connect('file:' + str(database) + '?mode=ro', uri=True)

def wait_for(condition, message):
    deadline = time.monotonic() + 12
    while time.monotonic() < deadline:
        try:
            if condition():
                return
        except (sqlite3.Error, FileNotFoundError):
            pass
        time.sleep(0.1)
    raise AssertionError(message)

def key(name):
    code = x11.XKeysymToKeycode(display, x11.XStringToKeysym(name.encode()))
    if not code:
        raise AssertionError('Missing synthetic key: ' + name)
    xtst.XTestFakeKeyEvent(display, code, 1, 0)
    xtst.XTestFakeKeyEvent(display, code, 0, 0)
    x11.XFlush(display)
    time.sleep(0.02)

def type_text(text):
    for char in text:
        key('space' if char == ' ' else char)

wait_for(lambda: database.exists(), 'Native database did not initialize')
window_tree = subprocess.check_output(['xwininfo', '-root', '-tree'], text=True)
match = re.search(r'(0x[0-9a-f]+) "XL Billing', window_tree)
if not match:
    raise AssertionError('Native Tauri window missing')
x11.XSetInputFocus(display, int(match.group(1), 16), 2, 0)
x11.XFlush(display)
time.sleep(1)
with connect() as connection:
    assert connection.execute('SELECT count(*) FROM businesses').fetchone()[0] == 0
# Business name receives initial focus in the actual WebKit window.
type_text(expected)
key('Tab')
type_text('42 demo lane')
key('Tab')
type_text('0000000000')
key('Tab')
key('Return')

def saved():
    with connect() as connection:
        return connection.execute('SELECT name FROM businesses').fetchone() == (expected,)

wait_for(saved, 'Native UI save_business IPC did not persist the synthetic business')
time.sleep(2)
key('F2')
time.sleep(0.5)
evidence = Path(os.environ.get('XL_NATIVE_EVIDENCE', 'artifacts/rapid-mvp/native'))
evidence.mkdir(parents=True, exist_ok=True)
subprocess.run(['import', '-window', 'root', str(evidence / 'native-linux-smoke.png')], check=True)
with connect() as connection:
    health = connection.execute('PRAGMA integrity_check').fetchone()[0]
    assert health == 'ok'
    assert connection.execute('SELECT count(*) FROM invoices').fetchone()[0] == 0
    assert connection.execute("SELECT count(*) FROM audit_events WHERE entity_type='business' AND action='CREATED'").fetchone()[0] == 1
    result = {'platform': 'Linux GTK/WebKit/X11; real Tauri window and IPC',
              'windowRendered': True, 'businessSavedThroughNativeUI': True,
              'integrity': health,
              'schemaVersion': connection.execute('SELECT max(version) FROM schema_migrations').fetchone()[0],
              'businesses': 1,
              'invoices': 0, 'businessAuditEvents': 1,
              'webKitSandboxDisabled': False, 'windowsVerified': False}
(evidence / 'native-smoke.json').write_text(json.dumps(result, indent=2) + '\n')
print('PASS: native Tauri UI saved the synthetic business through Rust IPC; database integrity ok; audited once.')
