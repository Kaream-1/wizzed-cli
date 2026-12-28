'use strict';
const test = require('node:test'), assert = require('assert');
const { queue } = require('../src/queue.js'), { sender } = require('../src/server.js'), { work } = require('../src/worker.js');

const setUp = () => { const q = queue(), sent = [], clock = { now: 0 }; return { q, sent, clock, worker: (name, send = async mail => { sent.push(mail); }) => ({ name, queue: q, send, now: () => clock.now }) }; };

test('mails are sent in their order', async () => {
  const { q, sent, worker } = setUp();
  q.add('one'); q.add('two');
  while (await work(worker('a')));
  assert.deepEqual(sent, ['one', 'two']);
});

test('while one worker sends, another one does not get the job', async () => {
  const { q, sent, worker } = setUp();
  q.add('one');
  const first = work(worker('a'));
  assert.equal(await work(worker('b')), false);
  await first;
  assert.deepEqual(sent, ['one']);
});

test('after an error the job rests, and after three nobody tries it again', async () => {
  const { q, clock, worker } = setUp(), bad = worker('a', async () => { throw new Error('busy'); });
  q.add('one');
  for (let i = 0; i < 3; i++) { assert.equal(await work(bad), true); assert.equal(await work(bad), false); clock.now += 300 * 1000; }
  assert.equal(q.list()[0].state, 'failed');
});

test('a broken connection is opened once more', async () => {
  let opened = 0;
  const send = sender(async () => ({ send: async () => { if (++opened === 1) throw Object.assign(new Error('broken'), { code: 'BROKEN' }); return 'ok'; }, close() {} }));
  assert.equal(await send('one'), 'ok');
});
