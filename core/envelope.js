'use strict';
// The one form of every answer (Spec 01, section 4.1) and the meaning of the exit codes (section 4.2).

const EXIT = Object.freeze({ done: 0, problems: 1, wrongUse: 2, refused: 3, notReady: 4, outside: 5, limit: 6 });

// Thrown by any part of core/ to end a command. `errors` replaces the one reason by several; `data` goes into the answer.
class WzError extends Error {
  constructor(exitCode, code, message, hint = null, { errors = [{ code, message, hint }], data = {} } = {}) {
    super(message);
    Object.assign(this, { exitCode, code, errors, data });
  }
}

const note = ({ code, message, hint = null }) => ({ code, message, hint });

function envelope(command, { exitCode = EXIT.done, data = {}, warnings = [], errors = [] }) {
  if (!Object.values(EXIT).includes(exitCode)) throw new Error(`exit code ${exitCode} has no meaning`);
  const ok = exitCode === EXIT.done;
  if (ok !== (errors.length === 0)) throw new Error(`${command}: exit code ${exitCode} with ${errors.length} errors`);
  return { schemaVersion: 1, command, ok, exitCode, data, warnings: warnings.map(note), errors: errors.map(note) };
}

// A fault inside wz ends with 5, "the result may be unknown". It must not look like a failed check, which is 1.
function failure(command, error) {
  if (error instanceof WzError) return envelope(command, error);
  return envelope(command, {
    exitCode: EXIT.outside, data: { stack: String(error?.stack ?? error) },
    errors: [{ code: 'INTERNAL', message: String(error?.message ?? error), hint: 'This is a fault in wz, not in your project' }],
  });
}

module.exports = { EXIT, WzError, envelope, failure };
