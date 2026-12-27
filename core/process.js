'use strict';
// Starts other programs (Spec 01, section 4.4). A command is a list of words and never the text of a shell.
const fs = require('fs'), path = require('path');
const { spawn } = require('child_process');
const { EXIT, WzError } = require('./envelope.js');

const windows = process.platform === 'win32';
const SCRIPT = /\.(cmd|bat)$/i, STARTABLE = ['.COM', '.EXE', '.BAT', '.CMD'];

function variable(env, name) {
  if (!windows) return env[name];
  const key = Object.keys(env).find(k => k.toUpperCase() === name);
  return key && env[key];
}

function isProgram(file) {
  try {
    if (!fs.statSync(file).isFile()) return false;
    if (!windows) fs.accessSync(file, fs.constants.X_OK);
    return true;
  } catch { return false; }
}

// Git for Windows puts a small starter into the search path, <Git>\cmd\git.exe. All it does is start the real program, so every question to Git
// would cost two starts, and a start takes a quarter of a second on some computers. Both read the same settings and find the same shell.
function withoutStarter(file) {
  if (!windows || !/\\cmd\\git\.exe$/i.test(file)) return file;
  return ['mingw64', 'clangarm64', 'mingw32'].map(part => path.resolve(file, '..', '..', part, 'bin', 'git.exe')).find(isProgram) ?? file;
}

// The file that a command word means. Relative and empty entries of the search path are left out:
// they would let a project put its own file in the place of a program.
function findFile(word, cwd, env) {
  const named = word.includes('/') || (windows && word.includes('\\'));
  const folders = named ? [cwd] : (variable(env, 'PATH') ?? '').split(path.delimiter).filter(path.isAbsolute);
  let names = [word];
  if (windows) {
    const endings = (variable(env, 'PATHEXT') ?? STARTABLE.join(';')).toUpperCase().split(';').filter(e => STARTABLE.includes(e));
    names = [...(endings.includes(path.extname(word).toUpperCase()) ? [word] : []), ...endings.map(e => word + e.toLowerCase())];
  }
  for (const folder of folders) for (const name of names) {
    const file = path.resolve(folder, name);
    if (word && isProgram(file)) return named ? file : withoutStarter(file);
  }
  throw new WzError(EXIT.notReady, 'COMMAND_NOT_FOUND', `The program "${word}" was not found`);
}

// For a word inside the command line of cmd.exe. A backslash before the closing quote must be doubled.
const quote = word => /^[\w.\-\\/:@+]+$/.test(word) ? word : `"${word.replace(/\\+$/, '$&$&')}"`;

// What has to be started for these words: { file, args, options }
function locate([word, ...rest], { cwd, env = process.env }) {
  const file = findFile(word, cwd, env);
  if (!windows || !SCRIPT.test(file)) return { file, args: rest, options: {} };
  // Such a file is read by cmd.exe, which gives these characters a meaning even between quotes.
  const risky = [file, ...rest].find(w => /["%!&|<>^\r\n]/.test(w));
  if (risky !== undefined) {
    throw new WzError(EXIT.wrongUse, 'UNSAFE_WORD', `${JSON.stringify(risky)} cannot be given to ${path.basename(file)}`,
      'Words for a .cmd or .bat file must not contain " % ! & | < > ^ or a line break');
  }
  return {
    file: path.join(variable(env, 'SYSTEMROOT') ?? 'C:\\Windows', 'System32', 'cmd.exe'),
    args: ['/d', '/s', '/c', `"${[file, ...rest].map(quote).join(' ')}"`],
    options: { windowsVerbatimArguments: true },
  };
}

// Starts a command and returns the child process. Other options are those of child_process.spawn.
function start(words, { cwd, env = process.env, ...more }) {
  const { file, args, options } = locate(words, { cwd, env });
  return spawn(file, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...more, ...options });
}

// Starts a command, waits for its end and keeps its output: { exitCode, signal, stdout, stderr }
// exitCode is null if it was stopped, for example by the option `timeout` in milliseconds.
// `input` is given to the program; with `binary` its standard output is a Buffer.
function capture(words, { input, binary = false, ...options }) {
  return new Promise((resolve, reject) => {
    const child = start(words, input === undefined ? options : { ...options, stdio: ['pipe', 'pipe', 'pipe'] }), parts = { stdout: [], stderr: [] };
    for (const name of Object.keys(parts)) child[name].on('data', data => parts[name].push(data));
    if (input !== undefined) child.stdin.on('error', () => {}).end(input); // A program that ends early tells its reason itself.
    child.on('error', e => reject(new WzError(EXIT.outside, 'CANNOT_START', `"${words[0]}" could not be started in ${options.cwd}: ${e.message}`)));
    child.on('close', (exitCode, signal) => {
      const [stdout, stderr] = [parts.stdout, parts.stderr].map(p => Buffer.concat(p));
      resolve({ exitCode, signal, stdout: binary ? stdout : stdout.toString('utf8'), stderr: stderr.toString('utf8') });
    });
  });
}

module.exports = { locate, start, capture };
