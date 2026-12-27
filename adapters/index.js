'use strict';
// Every agent that wz can start, by the name of its folder. A new adapter gets its line here: core/ names no agent and loads only fixed files.
module.exports = { claude: require('./claude/index.js') };
