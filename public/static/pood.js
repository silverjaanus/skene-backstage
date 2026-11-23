// Tootelehe pakiautomaadi otsing. Ilma selleta töötab tavaline valikukast (server koostab selle).
(function () {
  var sel = document.querySelector('select.shipsel');
  var q = document.querySelector('input.shipq');
  if (!sel || !q) return;
  // Esimesed valikud ("— vali —", kokkuleppel) jäävad alati alles; grupid (asulad) filtreeritakse.
  var fixed = Array.prototype.filter.call(sel.children, function (el) { return el.tagName === 'OPTION'; });
  var groups = Array.prototype.filter.call(sel.children, function (el) { return el.tagName === 'OPTGROUP'; }).map(function (g) {
    return {
      label: g.label,
      opts: Array.prototype.map.call(g.children, function (o) { return { value: o.value, text: o.textContent }; }),
    };
  });
  var norm = function (s) { return s.toLocaleLowerCase('et').normalize('NFD').replace(/[̀-ͯ]/g, ''); };
  function render(term) {
    var t = norm(term.trim());
    var keep = sel.value;
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    fixed.forEach(function (o) { sel.appendChild(o); });
    groups.forEach(function (g) {
      var townHit = !t || norm(g.label).indexOf(t) !== -1;
      var opts = townHit ? g.opts : g.opts.filter(function (o) { return norm(o.text).indexOf(t) !== -1; });
      if (!opts.length) return;
      var og = document.createElement('optgroup');
      og.label = g.label;
      opts.forEach(function (o) {
        var el = document.createElement('option');
        el.value = o.value;
        el.textContent = o.text;
        og.appendChild(el);
      });
      sel.appendChild(og);
    });
    sel.value = keep;
    if (sel.value !== keep) sel.value = '';
  }
  q.hidden = false;
  q.addEventListener('input', function () { render(q.value); });
})();
