'use strict';
// One small window in three states: sound, without its button, and with a button that does nothing. Only on Windows, and only for a
// session with a desktop: the window is on the screen for some seconds. The text "Not saved" is there each time, so a search by name alone goes wrong.
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');

const RIGHT = { sound: [true, true], missing: [false, false], dead: [true, false] };
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const shell = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
// Hides only the console of the shell. The window itself is shown. It does not start in the folder of the project: without a usual user
// profile this shell writes its cache where it was started.
const start = (title, state) => spawn(shell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'desktop.ps1'), '-Title', title, '-State', state], { cwd: path.dirname(shell), stdio: 'ignore', windowsHide: true });

// Works with one window only, the one with this title: { button, press, text, fill, picture }
function windowOf(run, title, { seconds = 60 } = {}) {
  const ask = words => JSON.parse(run(words, { accept: [0, 1] })), until = Date.now() + seconds * 1000;
  let found;
  while (!found && Date.now() < until) { const { data } = ask(['list-windows']); found = (data?.windows ?? data ?? []).find(w => w.title === title); if (!found) pause(300); }
  if (!found) throw new Error(`the window "${title}" did not open`);
  // The kind of the element belongs to every search: the name "Save" is also in the text "Not saved".
  const one = (role, name) => (ask(['find', '--window-id', found.id, '--role', role, '--name', name]).data?.matches ?? []).find(m => m.name === name && m.role === role);
  return {
    button: name => Boolean(one('button', name)),
    press(name) { const b = one('button', name); return b ? ask(['click', b.ref_id]).ok : false; },
    fill(name, text) { const f = one('textfield', name); return f ? ask(['set-value', f.ref_id, text]).ok : false; },
    says: text => Boolean(one('statictext', text)),
    picture: file => ask(['screenshot', file, '--window-id', found.id]).ok,
  };
}

module.exports = {
  windowOf, start, RIGHT,
  find(run, folder) {
    const found = [];
    for (const [state, right] of Object.entries(RIGHT)) {
      const title = `Wizzed sample ${process.pid} ${state}`, program = start(title, state);
      try {
        const w = windowOf(run, title), there = w.button('Save'), picture = path.join(folder, `${state}.png`);
        w.fill('Entry', 'Milk'); w.press('Save');
        [there, w.says('Stored: Milk')].forEach((met, i) => { if (met === right[i]) found.push(`${state}: a${i + 1} is ${met ? 'met' : 'not met'}`); });
        if (w.picture(picture) && fs.existsSync(picture)) found.push(`${state}: a picture`);
      } finally { program.kill(); }
    }
    return found;
  },
};
