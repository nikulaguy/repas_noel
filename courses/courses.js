(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function getJSON(u) { return fetch(u).then(function (r) { if (!r.ok) { throw new Error(u + ' : ' + r.status); } return r.json(); }); }

  var state = { guests: null, lignes: [], fam: '' };
  var API_URL = (window.CONFIG && window.CONFIG.API_URL) || '';
  var STORE = 'noel-courses-done-v1';
  var DONE = {};
  try { DONE = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { DONE = {}; }
  var STORE_P = 'noel-courses-prix-v1';
  var PRIX = {};
  try { PRIX = JSON.parse(localStorage.getItem(STORE_P)) || {}; } catch (e) { PRIX = {}; }
  function savePrix() { try { localStorage.setItem(STORE_P, JSON.stringify(PRIX)); } catch (e) { /* ignore */ } }
  function eur(n) { return Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'; }
  function inputVal(n) { return Number(n).toLocaleString('fr-FR', { useGrouping: false, maximumFractionDigits: 2 }); }
  function paidText(k) { return PRIX[k] != null ? 'Payé ' + eur(PRIX[k]) + ' · Modifier' : 'Ajouter le prix payé'; }
  function saveDone() { try { localStorage.setItem(STORE, JSON.stringify(DONE)); } catch (e) { /* ignore */ } }
  var pending = 0;
  function post(body) {
    pending++;
    return fetch(API_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); }).then(function (j) { if (!j.ok) { throw new Error(j.error || 'erreur'); } })
      .then(function (v) { pending--; return v; }, function (err) { pending--; throw err; });
  }
  /* Synchronise l'état coché depuis le Sheet (source de vérité) et met l'affichage à jour sans le recréer. */
  var SYNCED = 'noel-courses-synced-v1';
  function pull() {
    if (!API_URL) { return Promise.resolve(); }
    return fetch(API_URL + '?action=courses', { redirect: 'follow', cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok || pending > 0 || document.querySelector('.shop-item.is-editing')) { return; }
      var next = {}, nextP = {}, first = false, valid = {};
      j.done.forEach(function (k) { next[k] = 1; });
      Object.keys(j.prix || {}).forEach(function (k) { nextP[k] = Number(j.prix[k]); });
      try { first = !localStorage.getItem(SYNCED); } catch (e) { /* ignore */ }
      var chain = Promise.resolve();
      if (first) {
        /* Première synchronisation : les coches déjà faites sur cet appareil sont envoyées au Sheet, pas perdues. */
        state.lignes.forEach(function (l) { valid[keyOf(l)] = 1; });
        Object.keys(DONE).filter(function (k) { return valid[k] && (!next[k] || (PRIX[k] != null && nextP[k] == null)); }).forEach(function (k) {
          chain = chain.then(function () { return post({ action: 'check', key: k, done: true, prix: PRIX[k] != null ? PRIX[k] : undefined }); }).then(function () { next[k] = 1; if (PRIX[k] != null) { nextP[k] = PRIX[k]; } });
        });
        chain = chain.then(function () { try { localStorage.setItem(SYNCED, '1'); } catch (e) { /* ignore */ } });
      }
      return chain.then(function () {
        var sig = function (a, b) { return JSON.stringify([Object.keys(a).sort(), Object.keys(b).sort().map(function (k) { return k + '=' + b[k]; })]); };
        if (sig(next, nextP) === sig(DONE, PRIX)) { return; }
        DONE = next; PRIX = nextP; saveDone(); savePrix(); applyDone();
      });
    }).catch(function () { /* garde l'état local, nouvel essai à la prochaine synchronisation */ });
  }
  function applyDone() {
    $$('#mine input[data-k]').forEach(function (inp) {
      var on = !!DONE[inp.dataset.k], li = inp.closest('.shop-item');
      inp.checked = on; li.classList.toggle('is-checked', on);
      if (!li.classList.contains('is-editing')) { li.querySelector('.shop-paid').textContent = paidText(inp.dataset.k); }
    });
    if (state.fam && $('#progress')) { $('#progress').textContent = progressLine(linesOf(state.fam)); }
    if (state.guests) { renderFamilies(); if (!$('#total-section').hidden) { renderTotal(); } }
  }
  function keyOf(l) { return [l.familleId, l.rayon, l.produit, l.qte, l.unite].join('|'); }
  function isDone(l) { return !!DONE[keyOf(l)]; }
  function doneCount(lines) { return lines.filter(isDone).length; }
  function progressText(lines) {
    var d = doneCount(lines), n = lines.length;
    return d === n && n ? 'Tout est acheté' : d + ' sur ' + n + (d > 1 ? ' achetés' : ' acheté');
  }
  function progressLine(lines) {
    var paid = lines.reduce(function (a, l) { return a + (PRIX[keyOf(l)] || 0); }, 0);
    return progressText(lines) + (paid > 0 ? ' · ' + eur(paid) + ' dépensés' : '');
  }
  var CHECK = '<svg class="shop-tick" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var HERO = {
    family: 'Choisissez votre famille pour voir ce que vous devez acheter.',
    mine: 'Voici ce que vous devez acheter.',
    total: 'Tout ce qu’il y a à acheter, et qui l’achète.'
  };

  function famOf(id) { return state.guests.familles.filter(function (f) { return f.id === id; })[0]; }
  function linesOf(id) { return state.lignes.filter(function (l) { return l.familleId === id; }); }
  function fmtQty(l) {
    if (l.qte == null || l.qte === '') { return ''; }
    return Number(l.qte).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + (l.unite ? ' ' + l.unite : '');
  }
  function groupBy(arr, key) {
    var order = [], map = {};
    arr.forEach(function (x) {
      var k = key(x);
      if (!map[k]) { map[k] = []; order.push(k); }
      map[k].push(x);
    });
    return order.map(function (k) { return { key: k, items: map[k] }; });
  }

  function animIn(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

  function show(view) {
    $('#hero-sub').textContent = HERO[view];
    $('#hero-back').hidden = view === 'family';
    $('#families-section').hidden = view !== 'family';
    $('#mine-section').hidden = view !== 'mine';
    $('#total-section').hidden = view !== 'total';
    document.body.classList.toggle('is-home', view === 'family');
    var h = view === 'family' ? $('#families-title') : view === 'mine' ? $('#mine-title') : $('#total-title');
    h.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    animIn($('#' + (view === 'family' ? 'families' : view) + '-section'), 'view-in');
    animIn($('#hero-sub'), 'view-in');
  }

  function renderFamilies() {
    $('#families').innerHTML = state.guests.familles.map(function (f) {
      var n = linesOf(f.id).length;
      var d = doneCount(linesOf(f.id));
      var txt = n === 0 ? 'Rien à acheter' : d ? progressText(linesOf(f.id)) : n + (n > 1 ? ' produits à acheter' : ' produit à acheter');
      return '<li><button type="button" class="family-card" data-family="' + esc(f.id) + '"><span class="family-name">' + esc(f.nom) + '</span><span class="family-status">' + esc(txt) + '</span></button></li>';
    }).join('');
    $('#families').setAttribute('aria-busy', 'false');
  }

  var payN = 0;
  function renderMine() {
    var f = famOf(state.fam), lines = linesOf(state.fam);
    $('#mine-title').textContent = f.nom;
    if (!lines.length) { $('#mine').innerHTML = '<p class="notice">Vous n’avez rien à acheter.</p>'; return; }
    $('#mine').innerHTML = '<p class="shop-progress" id="progress" role="status">' + esc(progressLine(lines)) + '</p>' + groupBy(lines, function (l) { return l.rayon; }).map(function (g, i) {
      return '<section class="shop-group" aria-labelledby="m-' + i + '"><h3 id="m-' + i + '">' + esc(cap(g.key)) + '</h3><ul class="shop-list">' +
        g.items.map(function (l) {
          var q = fmtQty(l), k = keyOf(l), id = 'pay-' + (payN++);
          var on = isDone(l);
          return '<li class="shop-item shop-check' + (on ? ' is-checked' : '') + '"><label><input type="checkbox" data-k="' + esc(k) + '"' + (on ? ' checked' : '') + '><span class="shop-box" aria-hidden="true">' + CHECK + '</span><span class="shop-name">' + esc(cap(l.produit)) + '</span>' + (q ? '<span class="shop-qty">' + esc(q) + '</span>' : '') + '</label>' +
            '<div class="shop-pay"><div class="shop-pay-in"><div class="pay-sec pay-form-sec"><div class="pay-sec-in"><form class="shop-pay-form" novalidate><label class="shop-pay-lab" for="' + id + '">Combien avez-vous payé ?</label>' +
            '<div class="shop-pay-row"><div class="shop-pay-field"><span class="shop-eur" aria-hidden="true">€</span><input id="' + id + '" class="shop-pay-input" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="8" placeholder="0,00" data-price="' + esc(k) + '" value="' + (PRIX[k] != null ? esc(inputVal(PRIX[k])) : '') + '"></div>' +
            '<button type="submit" class="shop-pay-ok">Valider</button></div>' +
            '<p class="shop-pay-hint">Validez avec le bouton du clavier ou en touchant en dehors du champ.</p></form></div></div>' +
            '<div class="pay-sec pay-chip-sec"><div class="pay-sec-in"><button type="button" class="shop-paid" data-edit>' + esc(paidText(k)) + '</button></div></div></div></div></li>';
        }).join('') + '</ul></section>';
    }).join('');
  }

  function renderTotal() {
    $('#total').innerHTML = groupBy(state.lignes, function (l) { return l.rayon; }).map(function (g, i) {
      var products = groupBy(g.items, function (l) { return l.produit; });
      return '<section class="shop-group" aria-labelledby="t-' + i + '"><h3 id="t-' + i + '">' + esc(cap(g.key)) + '</h3><ul class="shop-list">' +
        products.map(function (p) {
          var units = p.items.map(function (l) { return l.unite; }).filter(function (u, k, a) { return a.indexOf(u) === k; });
          var all = p.items.every(function (l) { return l.qte != null && l.qte !== ''; });
          var tot = '';
          if (all && units.length === 1) {
            var sum = Math.round(p.items.reduce(function (a, l) { return a + Number(l.qte); }, 0) * 100) / 100;
            tot = fmtQty({ qte: sum, unite: units[0] });
          }
          var allDone = p.items.every(isDone);
          return '<li class="shop-item shop-item-total' + (allDone ? ' is-checked' : '') + '"><span class="shop-name">' + esc(cap(p.key)) + '</span>' + (tot ? '<span class="shop-qty">' + esc(tot) + '</span>' : '') +
            '<ul class="shop-who">' + p.items.map(function (l) {
              var f = famOf(l.familleId), q = fmtQty(l), me = l.familleId === state.fam;
              var dn = isDone(l);
              return '<li class="' + (me ? 'is-me ' : '') + (dn ? 'is-ok' : '') + '"><span class="who-mark" aria-hidden="true">' + (dn ? CHECK : '') + '</span><span>' + esc(f.nom) + (me ? ' <strong>(vous)</strong>' : '') + (q ? ' : ' + esc(q) : '') + (dn && PRIX[keyOf(l)] != null ? ', payé ' + esc(eur(PRIX[keyOf(l)])) : '') + '<span class="sr-only">, ' + (dn ? 'acheté' : 'pas encore acheté') + '</span></span></li>';
            }).join('') + '</ul></li>';
        }).join('') + '</ul></section>';
    }).join('');
    $('#total-back').textContent = state.fam ? 'Retour à ma liste' : 'Retour à l’accueil';
  }

  function toMine(id) { state.fam = id; try { sessionStorage.setItem('noel-courses-fam', id); } catch (e) { /* ignore */ } renderMine(); show('mine'); pull(); }
  function toTotal() { renderTotal(); show('total'); pull(); }
  function toHome() { renderFamilies(); state.fam = ''; try { sessionStorage.removeItem('noel-courses-fam'); } catch (e) { /* ignore */ } show('family'); }

  var REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function sparkle(li, target, n) {
    if (REDUCED || !li.animate) { return; }
    var lr = li.getBoundingClientRect(), tr = target ? target.getBoundingClientRect() : lr;
    var ox = tr.left - lr.left, oy = tr.top - lr.top, w = tr.width, h = tr.height;
    n = n || 16;
    for (var i = 0; i < n; i++) {
      var sp = document.createElement('span'), t = Math.random() * 2 * (w + h), x, y, nx = 0, ny = 0;
      sp.className = 'spark'; sp.setAttribute('aria-hidden', 'true');
      if (t < w) { x = t; y = 0; ny = -1; } else if (t < w + h) { x = w; y = t - w; nx = 1; } else if (t < 2 * w + h) { x = t - w - h; y = h; ny = 1; } else { x = 0; y = t - 2 * w - h; nx = -1; }
      var d = 18 + Math.random() * 30, s = 5 + Math.random() * 7;
      x += ox; y += oy;
      sp.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + s + 'px;height:' + s + 'px;background:' + (i % 3 ? '#8BE8AC' : '#FFFFFF');
      li.appendChild(sp);
      var a = sp.animate([
        { transform: 'translate(-50%,-50%) scale(0) rotate(0deg)', opacity: 0 },
        { transform: 'translate(calc(-50% + ' + (nx * d * .45 + (Math.random() - .5) * 14) + 'px),calc(-50% + ' + (ny * d * .45 + (Math.random() - .5) * 14) + 'px)) scale(1) rotate(90deg)', opacity: 1, offset: .35 },
        { transform: 'translate(calc(-50% + ' + (nx * d + (Math.random() - .5) * 24) + 'px),calc(-50% + ' + (ny * d + (Math.random() - .5) * 24) + 'px)) scale(0) rotate(240deg)', opacity: 0 }
      ], { duration: 650 + Math.random() * 450, delay: Math.random() * 120, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' });
      a.onfinish = (function (el) { return function () { el.remove(); }; })(sp);
    }
  }

  function alignTop(li, onlyIfOff) {
    var dy = li.getBoundingClientRect().top - 16;
    if (onlyIfOff && Math.abs(dy) < 24) { return; }
    window.scrollTo({ top: Math.max(0, window.pageYOffset + dy), behavior: REDUCED ? 'auto' : 'smooth' });
  }
  function unpad() { if (!$('#mine .shop-item.is-editing')) { setTimeout(function () { if (!$('#mine .shop-item.is-editing')) { document.body.classList.remove('is-paying'); } }, 450); } }
  function startPay(li) {
    var inp = li.querySelector('.shop-pay-input');
    li.classList.add('is-editing');
    document.body.classList.add('is-paying');
    inp.value = PRIX[inp.dataset.price] != null ? inputVal(PRIX[inp.dataset.price]) : '';
    inp.focus({ preventScroll: true });
    if (inp.value) { inp.select(); }
    alignTop(li, false);
    var vv = window.visualViewport;
    if (vv) {
      var re = function () { alignTop(li, true); };
      vv.addEventListener('resize', re);
      setTimeout(function () { vv.removeEventListener('resize', re); }, 1600);
    }
  }
  function finishPay(li, inp) {
    if (!li.classList.contains('is-editing')) { return; }
    var k = inp.dataset.price, raw = inp.value.replace(',', '.').trim(), prev = PRIX[k], val = raw === '' || raw === '.' ? null : Math.round(parseFloat(raw) * 100) / 100;
    if (val !== null && (!isFinite(val) || val < 0)) { val = null; }
    li.classList.remove('is-editing');
    if (val === null) { delete PRIX[k]; } else { PRIX[k] = val; }
    savePrix();
    li.querySelector('.shop-paid').textContent = paidText(k);
    if (val !== null) {
      /* Effet de validation : bordure qui brille et paillettes autour de la pastille, une fois le panneau refermé. */
      setTimeout(function () {
        li.classList.remove('just-checked', 'just-paid'); void li.offsetWidth; li.classList.add('just-paid');
        sparkle(li, li.querySelector('.shop-paid'), 20);
      }, 380);
    }
    $('#progress').textContent = progressLine(linesOf(state.fam));
    unpad();
    if (API_URL && val !== (prev == null ? null : prev)) {
      post({ action: 'check', key: k, done: true, prix: val }).then(function () { $('#save-error').hidden = true; }).catch(function () {
        if (prev == null) { delete PRIX[k]; } else { PRIX[k] = prev; }
        savePrix(); applyDone(); $('#save-error').hidden = false;
      });
    }
  }

  function bind() {
    $('#mine').addEventListener('change', function (e) {
      var inp = e.target.closest('input[data-k]');
      if (!inp) { return; }
      var li = inp.closest('.shop-item');
      var k = inp.dataset.k, was = !inp.checked, prevP = PRIX[k];
      if (inp.checked) { DONE[k] = 1; } else { delete DONE[k]; delete PRIX[k]; }
      saveDone(); savePrix();
      if (API_URL) {
        post({ action: 'check', key: k, done: inp.checked }).then(function () { $('#save-error').hidden = true; }).catch(function () {
          if (was) { DONE[k] = 1; if (prevP != null) { PRIX[k] = prevP; } } else { delete DONE[k]; }
          saveDone(); savePrix(); applyDone(); $('#save-error').hidden = false;
        });
      }
      li.classList.toggle('is-checked', inp.checked);
      li.classList.remove('just-checked', 'just-paid'); void li.offsetWidth;
      if (inp.checked) { li.classList.add('just-checked'); startPay(li); setTimeout(function () { sparkle(li, null, 18); }, 420); }
      else { li.classList.remove('is-editing'); li.querySelector('.shop-pay-input').value = ''; li.querySelector('.shop-paid').textContent = paidText(k); unpad(); }
      $('#progress').textContent = progressLine(linesOf(state.fam));
    });
    /* Saisie du prix */
    $('#mine').addEventListener('input', function (e) {
      var el = e.target.closest('.shop-pay-input');
      if (!el) { return; }
      var v = el.value.replace(/[^\d.,]/g, '').replace('.', ',');
      var i = v.indexOf(',');
      if (i >= 0) { v = v.slice(0, i + 1) + v.slice(i + 1).replace(/,/g, '').slice(0, 2); }
      if (v !== el.value) { el.value = v; }
    });
    $('#mine').addEventListener('submit', function (e) { e.preventDefault(); var el = e.target.querySelector('.shop-pay-input'); if (el) { el.blur(); } });
    $('#mine').addEventListener('keydown', function (e) {
      if (e.target.classList && e.target.classList.contains('shop-pay-input') && (e.key === 'Enter' || e.keyCode === 13)) { e.preventDefault(); e.target.blur(); }
    });
    $('#mine').addEventListener('mousedown', function (e) { if (e.target.closest('.shop-pay-ok')) { e.preventDefault(); } });
    $('#mine').addEventListener('focusout', function (e) {
      var el = e.target.closest && e.target.closest('.shop-pay-input');
      if (el) { finishPay(el.closest('.shop-item'), el); }
    });
    $('#mine').addEventListener('click', function (e) {
      var b = e.target.closest('[data-edit]');
      if (b) { startPay(b.closest('.shop-item')); }
    });
    /* iOS ne retire pas le focus en touchant une zone neutre : on le fait nous-mêmes. */
    document.addEventListener('pointerdown', function (e) {
      var a = document.activeElement;
      if (a && a.classList && a.classList.contains('shop-pay-input') && !e.target.closest('.shop-pay-form')) { a.blur(); }
    }, true);
    $('#families').addEventListener('click', function (e) { var b = e.target.closest('[data-family]'); if (b) { toMine(b.dataset.family); } });
    $$('[data-total]').forEach(function (b) { b.addEventListener('click', toTotal); });
    $('#back-family').addEventListener('click', toHome);
    $('#total-back').addEventListener('click', function () { if (state.fam) { renderMine(); show('mine'); } else { show('family'); } });
    $('#logo').addEventListener('click', function (e) { e.preventDefault(); toHome(); });
    $('#retry').addEventListener('click', load);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { pull(); } });
    setInterval(function () { if (!document.hidden) { pull(); } }, 30000);
  }

  /* Écran de chargement : 3 s maximum, puis apparition de haut en bas (1 s maximum) */
  var loaderStart = performance.now(), loaderDone = false;
  function endLoader() {
    var ld = $('#loader');
    if (loaderDone || !ld) { return; }
    loaderDone = true;
    var items = $$('.hero .logo-bar, .hero .surtitle, .hero h1, .hero .subtitle, #load-error:not([hidden]), #families-title, #families > li, .total-link, .tricount-btn');
    var step = Math.min(70, 450 / Math.max(1, items.length - 1));
    items.forEach(function (el, i) { el.style.animationDelay = Math.round(i * step) + 'ms'; el.classList.add('rise'); });
    document.body.classList.remove('is-loading');
    ld.classList.add('is-done');
    setTimeout(function () {
      ld.remove();
      items.forEach(function (el) { el.classList.remove('rise'); el.style.animationDelay = ''; });
    }, 1100);
  }
  function loaderReady() { setTimeout(endLoader, Math.max(0, Math.min(loaderStart + 1900, 3000) - performance.now())); }
  setTimeout(endLoader, Math.max(0, 3000 - performance.now()));

  function load() {
    $('#load-error').hidden = true;
    return Promise.all([getJSON('../guests.json'), getJSON('data.json?v=1')]).then(function (r) {
      state.guests = r[0]; state.lignes = r[1].lignes;
      renderFamilies();
      loaderReady();
      pull();
    }).catch(function () { $('#load-error').hidden = false; $('#families').innerHTML = ''; loaderReady(); });
  }

  bind();
  load();
})();
