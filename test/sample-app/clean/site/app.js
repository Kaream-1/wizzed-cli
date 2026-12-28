'use strict';
for (const button of document.querySelectorAll('.save')) button.addEventListener('click', () => { button.setAttribute('aria-pressed', 'true'); button.textContent = button.dataset.saved; });
document.querySelector('.borrow')?.addEventListener('click', e => { document.querySelector('.answer').textContent = e.target.dataset.done; });
