'use strict';
// The ways to isolate a session. An adapter of an agent names one of them (`isolation.way` in its adapter.json); core/isolation.js proves it before each start.
//   id, name     home: the home folder inside       hosts: the names under which a program inside would look for this device
//   mounts       what may be there although it lies on no disk of its own: places that hold nothing of the owner
//   state({ env }) → { ready, version, reason, hint }                 make({ name, purpose, image, addresses, env })   nothing is reachable but `addresses`
//   waysOut      what only this kind leaves open, { id: { what, text } }: `text` is for the shell inside and prints yes if it is open, else no
//   words(name, words, { cwd, env }) → the command of this device that runs `words` inside, with its input and output
//   refusals(name, { env }) → [{ address, count, reason }]            end(name, { env })      hasImage(tag, { env })   build({ folder, file, tag, env, seconds })
// `install` holds the addresses for the installation of parts, which no session gets.
module.exports = { list: { 'docker-sandboxes': require('./docker-sandboxes.js') }, install: ['registry.npmjs.org:443'] };
