'use strict';
// Whether the program that wrote something still runs. The number of a program is not enough: Windows gives it to another
// program again, often within seconds. But a program that started after something was written cannot have written it.
const fs = require('fs'), path = require('path');
const { execFile } = require('child_process');

const LIMIT = 15_000;
// Elsewhere the start of a program is reckoned from our own, which is known a little too late, and numbers come back far later.
const MARGIN = process.platform === 'win32' ? 0 : 2000;

// True also if the process belongs to somebody else and cannot be asked.
function exists(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; }
}

// Windows: the system's own shell knows it. That takes about a second, so all are asked at once.
// The second way also sees programs of other users.
function askWindows(pids) {
  const shell = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const text = `foreach ($i in ${pids.join(',')}) { try { $t = [Diagnostics.Process]::GetProcessById($i).StartTime } catch { $t = (Get-CimInstance Win32_Process -Filter "ProcessId=$i").CreationDate }; if ($t) { "$i $(([DateTimeOffset]$t).ToUnixTimeMilliseconds())" } }`;
  return new Promise(resolve => {
    const child = execFile(shell, ['-NoProfile', '-NonInteractive', '-Command', text], { cwd: path.dirname(shell), timeout: LIMIT, windowsHide: true },
      (e, out) => resolve(new Map([...(out ?? '').matchAll(/^(\d+) (\d+)\r?$/gm)].map(([, pid, ms]) => [+pid, +ms]))));
    child.stdin?.end();
  });
}

// In hundredths of a second after the start of the system. The name in the second field can hold spaces and brackets.
const ticks = pid => { const text = fs.readFileSync(`/proc/${pid}/stat`, 'latin1'); return +text.slice(text.lastIndexOf(')') + 2).split(' ')[19]; };

function readTable(pids) {
  const found = new Map(), own = Date.now() - process.uptime() * 1000;
  for (const pid of pids) try { const ms = own + (ticks(pid) - ticks(process.pid)) * 10; if (Number.isFinite(ms)) found.set(pid, ms); } catch { /* Not known. */ }
  return found;
}

// For each { pid, at }: does the program that had this number at this time (milliseconds, or the text of a date) still run?
// If the start of a program cannot be found out, or no time is given, it counts as running: nobody loses work through a guess.
async function areRunning(list) {
  const there = list.map(({ pid }) => exists(pid)), time = ({ at }) => typeof at === 'string' ? Date.parse(at) : at ?? NaN;
  const ask = [...new Set(list.filter((one, i) => there[i] && one.pid !== process.pid && Number.isFinite(time(one))).map(one => one.pid))];
  const starts = ask.length ? await (process.platform === 'win32' ? askWindows(ask) : readTable(ask)) : new Map();
  // Our own start needs no question. It is known a little too late, but nothing that we write is older.
  if (list.some(one => one.pid === process.pid)) starts.set(process.pid, Date.now() - process.uptime() * 1000);
  return list.map((one, i) => {
    if (!there[i] || starts.has(one.pid)) return there[i] && !(starts.get(one.pid) > time(one) + MARGIN);
    return !ask.includes(one.pid) || exists(one.pid); // Many programs are short: it can have ended while we asked.
  });
}

const isRunning = async (pid, at) => (await areRunning([{ pid, at }]))[0];

module.exports = { areRunning, isRunning };
