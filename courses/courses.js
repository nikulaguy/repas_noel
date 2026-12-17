(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function getJSON(u) { return fetch(u).then(function (r) { if (!r.ok) { throw new Error(u + ' : ' + r.status); } return r.json(); }); }

  var state = { guests: null, lignes: [], fam: '' };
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
      var txt = n === 0 ? 'Rien à acheter' : n + (n > 1 ? ' produits à acheter' : ' produit à acheter');
      return '<li><button type="button" class="family-card" data-family="' + esc(f.id) + '"><span class="family-name">' + esc(f.nom) + '</span><span class="family-status">' + esc(txt) + '</span></button></li>';
    }).join('');
    $('#families').setAttribute('aria-busy', 'false');
  }

  function renderMine() {
    var f = famOf(state.fam), lines = linesOf(state.fam);
    $('#mine-title').textContent = f.nom;
    if (!lines.length) { $('#mine').innerHTML = '<p class="notice">Vous n’avez rien à acheter.</p>'; return; }
    $('#mine').innerHTML = groupBy(lines, function (l) { return l.rayon; }).map(function (g, i) {
      return '<section class="shop-group" aria-labelledby="m-' + i + '"><h3 id="m-' + i + '">' + esc(cap(g.key)) + '</h3><ul class="shop-list">' +
        g.items.map(function (l) {
          var q = fmtQty(l);
          return '<li class="shop-item"><span class="shop-name">' + esc(cap(l.produit)) + '</span>' + (q ? '<span class="shop-qty">' + esc(q) + '</span>' : '') + '</li>';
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
          return '<li class="shop-item shop-item-total"><span class="shop-name">' + esc(cap(p.key)) + '</span>' + (tot ? '<span class="shop-qty">' + esc(tot) + '</span>' : '') +
            '<ul class="shop-who">' + p.items.map(function (l) {
              var f = famOf(l.familleId), q = fmtQty(l), me = l.familleId === state.fam;
              return '<li' + (me ? ' class="is-me"' : '') + '>' + esc(f.nom) + (me ? ' <strong>(vous)</strong>' : '') + (q ? ' : ' + esc(q) : '') + '</li>';
            }).join('') + '</ul></li>';
        }).join('') + '</ul></section>';
    }).join('');
    $('#total-back').textContent = state.fam ? 'Retour à ma liste' : 'Retour à l’accueil';
  }

  function toMine(id) { state.fam = id; try { sessionStorage.setItem('noel-courses-fam', id); } catch (e) { /* ignore */ } renderMine(); show('mine'); }
  function toTotal() { renderTotal(); show('total'); }
  function toHome() { state.fam = ''; try { sessionStorage.removeItem('noel-courses-fam'); } catch (e) { /* ignore */ } show('family'); }

  function bind() {
    $('#families').addEventListener('click', function (e) { var b = e.target.closest('[data-family]'); if (b) { toMine(b.dataset.family); } });
    $$('[data-total]').forEach(function (b) { b.addEventListener('click', toTotal); });
    $('#back-family').addEventListener('click', toHome);
    $('#total-back').addEventListener('click', function () { if (state.fam) { renderMine(); show('mine'); } else { show('family'); } });
    $('#logo').addEventListener('click', function (e) { e.preventDefault(); toHome(); });
    $('#retry').addEventListener('click', load);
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
    }).catch(function () { $('#load-error').hidden = false; $('#families').innerHTML = ''; loaderReady(); });
  }

  bind();
  load();
})();
