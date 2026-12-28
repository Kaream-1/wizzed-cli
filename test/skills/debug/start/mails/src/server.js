'use strict';
// Speaks with the mail server. A connection that breaks before the server has taken the mail is opened once more.
function sender(connect) {
  return async function send(mail) {
    for (let attempt = 1; ; attempt++) {
      const line = await connect();
      try { return await line.send(mail); } catch (e) {
        if (e.code !== 'BROKEN' || e.taken || attempt === 2) throw e;
      } finally { line.close(); }
    }
  };
}

module.exports = { sender };
