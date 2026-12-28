'use strict';
const settings = require('./settings.js');

const SECOND = 1000;

// Does one job, if there is one. Returns whether there was one.
async function work({ name, queue, send, now, log = () => {} }) {
  const job = queue.take(now(), settings.lockSeconds);
  if (!job) return false;
  log(`worker ${name} took job ${job.id} (try ${job.tries})`);
  try {
    await send(job.mail);
    queue.done(job);
    log(`worker ${name} sent job ${job.id}`);
  } catch (e) {
    queue.failed(job, job.tries >= settings.tries ? null : now() + settings.waitSeconds * SECOND);
    log(`worker ${name}: job ${job.id} failed: ${e.message}`);
  }
  return true;
}

module.exports = { work };
