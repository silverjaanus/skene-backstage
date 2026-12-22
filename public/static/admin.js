// Skene Backstage admin-paneel: aadressi soovitus, linkide read ja piltide üleslaadimine.
(function () {
  // Sama reegel mis serveris (src/names.js)
  function slugify(name) {
    return String(name || '')
      .normalize('NFKD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-')
      .slice(0, 40).replace(/-+$/g, '');
  }

  // Terve aadress -> ainult nimi, sama reegel mis serveris (slugFromInput)
  function slugOnly(v) {
    var s = v.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/?#].*$/, '');
    return /\.skene\.info$/.test(s) ? s.replace(/\.skene\.info$/, '').replace(/^www\./, '') : s;
  }

  // --- Uue lehe aadress ---
  var nameIn = document.querySelector('[data-slug-from]');
  var slugIn = document.querySelector('[data-slug]');
  var status = document.querySelector('[data-slug-status]');
  var touched = !!(slugIn && slugIn.value);
  var timer;
  function check() {
    clearTimeout(timer);
    timer = setTimeout(function () {
      var s = slugIn.value;
      if (!s) { status.textContent = ''; return; }
      fetch('/admin/nimi?s=' + encodeURIComponent(s), { credentials: 'same-origin' })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          status.textContent = j.ok ? 'Vaba: ' + j.preview : j.reason;
          status.setAttribute('data-ok', j.ok ? '1' : '0');
        })
        .catch(function () { status.textContent = ''; });
    }, 300);
  }
  if (slugIn && status) {
    slugIn.addEventListener('input', function () { touched = true; slugIn.value = slugIn.value.toLowerCase(); check(); });
    slugIn.addEventListener('change', function () { slugIn.value = slugOnly(slugIn.value); });
    if (nameIn) nameIn.addEventListener('input', function () { if (!touched) { slugIn.value = slugify(nameIn.value); check(); } });
  }

  // --- Linkide read: üles, alla, eemalda, lisa ---
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    e.preventDefault();
    var act = b.getAttribute('data-act');
    if (act === 'add') {
      var list = document.getElementById(b.getAttribute('data-list'));
      // Viimane rida on alati tühi uus rida (server lisab selle), seega kloonime selle, mitte olemasoleva suuruse
      var rows = list.querySelectorAll('.lrow');
      var c = rows[rows.length - 1].cloneNode(true);
      c.hidden = false;
      c.querySelectorAll('input[type=checkbox]').forEach(function (i) {
        var l = i.closest('label');
        (l || i).parentNode.removeChild(l || i);
      });
      c.querySelectorAll('input').forEach(function (i) { i.value = ''; });
      if (list.id === 'variant-list') {
        var ctl = c.querySelector('.ctl');
        if (ctl) ctl.textContent = 'uus rida';
      }
      list.appendChild(c);
      var first = c.querySelector('input:not([type=hidden])');
      if (first) first.focus();
      return;
    }
    var row = b.closest('.lrow');
    if (!row) return;
    if (act === 'up' && row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling);
    if (act === 'down' && row.nextElementSibling) row.parentNode.insertBefore(row.nextElementSibling, row);
    if (act === 'del') { row.querySelectorAll('input').forEach(function (i) { i.value = ''; }); row.hidden = true; }
  });

  // --- Pildid: vähendame brauseris ja laadime üles ---
  function load(file) {
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { res(img); };
      img.onerror = function () { rej(new Error('Seda faili ei saa pildina avada. Proovi JPEG- või PNG-pilti.')); };
      img.src = u;
    });
  }
  function toBlob(img, max) {
    var s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    var c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s);
    c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return new Promise(function (res) { c.toBlob(res, 'image/webp', 0.82); }).then(function (b) {
      if (b && b.type === 'image/webp') return b;
      return new Promise(function (res) { c.toBlob(res, 'image/jpeg', 0.85); });
    });
  }
  // Vahetame välja ainult pildikasti, et vormi kirjutatud salvestamata tekst jääks alles
  function swapArea(kind, res) {
    if (!res.ok) throw new Error('Lehe värskendamine ebaõnnestus.');
    return res.text().then(function (t) {
      var sel = '[data-img-area="' + kind + '"]';
      var fresh = new DOMParser().parseFromString(t, 'text/html').querySelector(sel);
      if (!fresh) throw new Error('Lehe värskendamine ebaõnnestus.');
      document.querySelector(sel).replaceWith(document.importNode(fresh, true));
    });
  }
  function say(kind, text) {
    var m = document.querySelector('[data-img-msg="' + kind + '"]');
    if (m) m.textContent = text;
  }

  document.addEventListener('change', function (e) {
    var inp = e.target;
    if (!inp.matches('input[type=file][data-kind]')) return;
    var f = inp.files && inp.files[0];
    if (!f) return;
    var kind = inp.getAttribute('data-kind');
    say(kind, 'Töötlen pilti…');
    inp.disabled = true;
    var fd = new FormData();
    fd.append('liik', kind);
    load(f)
      .then(function (img) {
        if (kind === 'photo') {
          return Promise.all([toBlob(img, 1600), toBlob(img, 800)]).then(function (b) { fd.append('suur', b[0], 'suur'); fd.append('vaike', b[1], 'vaike'); });
        }
        return toBlob(img, kind === 'product' ? 1200 : 800).then(function (b) { fd.append('suur', b, 'suur'); });
      })
      .then(function () {
        say(kind, 'Laen üles…');
        return fetch(inp.getAttribute('data-url'), { method: 'POST', body: fd, credentials: 'same-origin' });
      })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || 'Üleslaadimine ebaõnnestus.'); }); })
      .then(function () {
        return fetch(location.pathname, { credentials: 'same-origin' })
          .then(function (r) { return swapArea(kind, r); })
          .then(function () { say(kind, 'Pilt on lisatud.'); })
          .catch(function () { say(kind, 'Pilt on lisatud, aga siin veel ei paista. Salvesta tekst ja värskenda lehte.'); });
      })
      .catch(function (err) { say(kind, err.message); inp.disabled = false; inp.value = ''; });
  });

  // Pildi eemaldamine samuti ilma lehte uuesti laadimata
  document.addEventListener('submit', function (e) {
    var area = e.target.closest('[data-img-area]');
    if (!area) return;
    e.preventDefault();
    var kind = area.getAttribute('data-img-area');
    var btn = e.target.querySelector('button');
    btn.disabled = true;
    fetch(e.target.action, { method: 'POST', body: new URLSearchParams(new FormData(e.target)), credentials: 'same-origin' })
      .then(function (r) { return swapArea(kind, r); })
      .then(function () { say(kind, 'Pilt on eemaldatud.'); })
      .catch(function () { btn.disabled = false; say(kind, 'Eemaldamine ebaõnnestus. Proovi uuesti.'); });
  });

  // --- Salvestamata muudatused: brauser hoiatab enne lehelt lahkumist ---
  var keep = document.querySelector('form[data-keep]');
  if (keep) {
    var dirty = false;
    keep.addEventListener('input', function () { dirty = true; });
    keep.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (b && b.getAttribute('data-act') !== 'add') dirty = true;
    });
    keep.addEventListener('submit', function () { dirty = false; });
    window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  }
})();
