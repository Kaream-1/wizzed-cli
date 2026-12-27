// Runs before the scripts of each page: notes which elements wait for a click, because no page tells that afterwards.
(() => {
  const add = EventTarget.prototype.addEventListener, waiting = new WeakSet();
  EventTarget.prototype.addEventListener = function (type, ...rest) { if (type === 'click' && this instanceof Element) waiting.add(this); return add.call(this ?? window, type, ...rest); };
  Object.defineProperty(window, 'wzWaitsForClick', { value: element => waiting.has(element) });
})();
