'use strict';
// The jobs in the order in which they came. Nobody else changes them. All times are milliseconds.
function queue() {
  const jobs = [];
  let last = 0;
  return {
    add(mail) { const job = { id: ++last, mail, state: 'open', tries: 0, free: 0 }; jobs.push(job); return job.id; },

    // The oldest job that is free, locked from now on for `time`. Null if there is none.
    take(now, time) {
      const job = jobs.find(j => j.state === 'open' && j.free <= now);
      if (!job) return null;
      job.free = now + time;
      job.tries++;
      return job;
    },

    done(job) { job.state = 'sent'; },
    // Tried again at `free`, or never if that is null.
    failed(job, free) { if (free === null) job.state = 'failed'; else job.free = free; },
    list: () => jobs.map(j => ({ ...j })),
  };
}

module.exports = { queue };
