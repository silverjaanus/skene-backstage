// Tootelehe pakiautomaadi otsing: tulemused ilmuvad kirjutamise ajal lahtri alla, klõps valib automaadi.
// Ilma JavaScriptita jääb alles tavaline valikukast (server koostab selle).
(function () {
  var sel = document.querySelector('select.shipsel');
  if (!sel) return;

  // Smartposti automaadi lahter: nähtav ja kohustuslik ainult siis, kui Smartposti on valitud
  var freeBox = document.querySelector('.shiptext');
  var freeInput = freeBox && freeBox.querySelector('input');
  function toggleFree() {
    if (!freeBox) return;
    var on = sel.value === 'smartpost';
    freeBox.hidden = !on;
    freeInput.required = on;
  }
  sel.addEventListener('change', toggleFree);
  toggleFree();

  var box = document.querySelector('.shipsearch');
  if (!box) return;
  var q = box.querySelector('.shipq');
  var res = box.querySelector('.shipres');
  var chosen = box.querySelector('.shipchosen');
  var MAX = 8;
  var norm = function (s) { return s.toLocaleLowerCase('et').normalize('NFD').replace(/[̀-ͯ]/g, ''); };

  // Kõik valikud koos asulaga (otsitakse nii asula kui nime järgi)
  var all = [];
  Array.prototype.forEach.call(sel.querySelectorAll('option'), function (o) {
    if (!o.value) return;
    var town = o.parentNode.tagName === 'OPTGROUP' ? o.parentNode.label : '';
    var text = o.textContent + (town ? ' — ' + town : '');
    all.push({ value: o.value, text: text, key: norm(text) });
  });

  function showChosen() {
    var hit = all.filter(function (a) { return a.value === sel.value; })[0];
    chosen.hidden = !hit;
    chosen.textContent = hit ? 'Valitud: ' + hit.text : '';
  }

  function render() {
    var words = norm(q.value).split(/\s+/).filter(Boolean);
    while (res.firstChild) res.removeChild(res.firstChild);
    if (!words.length) { res.hidden = true; return; }
    var hits = all.filter(function (a) { return words.every(function (w) { return a.key.indexOf(w) !== -1; }); });
    if (!hits.length) {
      var li = document.createElement('li');
      li.className = 'none';
      li.textContent = 'Ei leidnud. Proovi linna või poe nime.';
      res.appendChild(li);
    }
    hits.slice(0, MAX).forEach(function (a) {
      var li = document.createElement('li');
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'option');
      b.textContent = a.text;
      b.addEventListener('click', function () {
        sel.value = a.value;
        q.value = '';
        res.hidden = true;
        showChosen();
        toggleFree();
        if (sel.value === 'smartpost' && freeInput) freeInput.focus();
      });
      li.appendChild(b);
      res.appendChild(li);
    });
    if (hits.length > MAX) {
      var more = document.createElement('li');
      more.className = 'none';
      more.textContent = 'Veel ' + (hits.length - MAX) + ' vastet — täpsusta otsingut.';
      res.appendChild(more);
    }
    res.hidden = false;
  }

  box.hidden = false;
  q.addEventListener('input', render);
  sel.addEventListener('change', showChosen);
  showChosen();
})();
