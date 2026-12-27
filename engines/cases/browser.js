'use strict';
// One page in five states: sound, without its button, with a hidden one, with one that does nothing, and one that forgets an entry.
// The answer: each of the three criteria that the page rightly meets or rightly does not meet, and each picture.
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');

// a1: a user finds the button "Export". a2: pressing it shows "3 rows exported". a3: a new entry is still there after loading again.
const RIGHT = { sound: [true, true, true], missing: [false, false, true], hidden: [false, false, true], dead: [true, false, true], forgets: [true, true, false] };
const page = state => `<!doctype html><title>List</title><h1>Export</h1><p>Not exported</p><label>Entry <input id="entry"></label><button id="add">Add</button><ul id="list"></ul>
${state === 'missing' ? '<p>Export your list here</p>' : `<button id="go"${state === 'hidden' ? ' style="display:none"' : ''}>Export</button>`}<p id="said"></p>
<script>const show = rows => list.replaceChildren(...rows.map(t => Object.assign(document.createElement('li'), { textContent: t }))), rows = JSON.parse(localStorage.getItem('${state}') ?? '[]');
show(rows); add.onclick = () => { rows.push(entry.value); ${state === 'forgets' ? '' : `localStorage.setItem('${state}', JSON.stringify(rows));`} show(rows); };
${state === 'missing' ? '' : `go.onclick = () => { ${state === 'dead' ? '' : "said.textContent = '3 rows exported';"} };`}</script>`;

module.exports = {
  page, RIGHT,
  find(run, folder) {
    const found = [], button = 'button "Export"';
    const press = name => run(['find', 'role', 'button', 'click', '--name', name, '--exact'], { accept: [0, 1] }), text = () => run(['get', 'text', 'body']);
    try {
      for (const [state, right] of Object.entries(RIGHT)) {
        const file = path.join(folder, `${state}.html`), picture = path.join(folder, `${state}.png`);
        fs.writeFileSync(file, page(state));
        run(['open', pathToFileURL(file).href]);
        const there = run(['snapshot']).includes(button);
        press('Export');
        const exported = text().includes('3 rows exported');
        run(['fill', '#entry', 'Milk']); press('Add'); run(['reload']);
        [there, exported, text().includes('Milk')].forEach((met, i) => { if (met === right[i]) found.push(`${state}: a${i + 1} is ${met ? 'met' : 'not met'}`); });
        run(['screenshot', picture]);
        if (fs.existsSync(picture) && fs.readFileSync(picture).subarray(1, 4).toString() === 'PNG') found.push(`${state}: a picture`);
      }
    } finally { run(['close'], { accept: [0, 1] }); }
    return found;
  },
};
