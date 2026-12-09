(function () {
  'use strict';

  var API_URL = (window.CONFIG && window.CONFIG.API_URL) || '';
  var DEMO_KEY = 'noel-demo-v1';
  var POLL_MS = 15000;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }

  var state = { menu: null, guests: null, people: [], familles: [], lastOk: null, timer: null };
  var PRES = { oui: 'Présent', non: 'Absent', incertain: 'Pas encore sûr', none: 'Sans réponse' };

  /* Données */

  function getJSON(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) { if (!r.ok) { throw new Error(url); } return r.json(); });
  }
  function apiGet() {
    if (!API_URL) {
      try { return Promise.resolve(JSON.parse(localStorage.getItem(DEMO_KEY)) || { people: [], familles: [] }); }
      catch (e) { return Promise.resolve({ people: [], familles: [] }); }
    }
    return fetch(API_URL + '?action=all', { redirect: 'follow' })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.ok) { throw new Error(j.error || 'api'); } return j; });
  }

  function rowOf(id) { return state.people.filter(function (r) { return r.id === id; })[0] || null; }
  function famRow(id) { return state.familles.filter(function (r) { return r.familleId === id; })[0] || null; }

  function peopleOf(f) {
    var known = f.personnes.map(function (p) { return { id: p.id, prenom: p.prenom, type: p.type, ajoute: false }; });
    state.people.forEach(function (r) {
      if (r.familleId === f.id && !known.some(function (k) { return k.id === r.id; })) {
        known.push({ id: r.id, prenom: r.prenom, type: r.type, ajoute: true });
      }
    });
    return known;
  }

  function statusOf(p) { var r = rowOf(p.id); return r && r.presence ? r.presence : 'none'; }

  function parseMaj(s) {
    if (!s) { return null; }
    var t = String(s).replace(/\s*\(.*\)\s*$/, '').replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T');
    var d = new Date(t);
    return isNaN(d.getTime()) ? null : d;
  }
  function fmtDate(d) {
    if (!d) { return ''; }
    return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  function n2(n) { return Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 2 }); }
  function list(a) { return a && a.length ? a.join(', ') : ''; }

  /* Onglet Réponses */

  function raclette(r) {
    if (!r || r.raclette === 'aucune' || !r.raclette) { return 'Pas de raclette'; }
    var parts = [r.raclette];
    if (r.typeRaclette && r.typeRaclette.length) { parts.push('Types : ' + list(r.typeRaclette)); }
    if (r.accessoires && r.accessoires.length) { parts.push('Accessoires : ' + list(r.accessoires)); }
    return parts.join(' · ');
  }
  function aperoText(r) {
    var a = (r.apero || []).slice();
    if (r.aperoAutre) { a.push('Autre : ' + r.aperoAutre); }
    return a.length ? a.join(', ') : 'Aucun';
  }
  function dessertText(r) {
    var a = (r.dessert || []).slice();
    if (r.dessertAutre) { a.push('Autre : ' + r.dessertAutre); }
    return a.length ? a.join(', ') : 'Aucun';
  }

  function isTodo(p) { var s = statusOf(p); return s === 'none' || s === 'incertain'; }

  function renderSummary(all) {
    var c = { oui: 0, incertain: 0, non: 0, none: 0 };
    all.forEach(function (p) { c[statusOf(p)]++; });
    var stat = function (n, l) { return '<div class="stat"><span class="stat-n">' + n + '</span><span class="stat-l">' + esc(l) + '</span></div>'; };
    $('#summary').innerHTML = stat(all.length, 'Invités') + stat(c.oui, 'Présents') + stat(c.incertain, 'Pas encore sûrs') + stat(c.non, 'Absents') + stat(c.none, 'Sans réponse');
  }

  function renderFamilies() {
    var only = $('#only-todo').checked, all = [], html = '';
    state.guests.familles.forEach(function (f) {
      var people = peopleOf(f);
      people.forEach(function (p) { all.push(p); });
      var c = { oui: 0, incertain: 0, non: 0, none: 0 };
      people.forEach(function (p) { c[statusOf(p)]++; });
      var fr = famRow(f.id);
      var app = fr && fr.appareil ? (fr.appareil === 'oui' ? 'Oui' + (fr.qui ? ' (' + esc(fr.qui) + ')' : '') : 'Non') : 'Pas de réponse';
      var shown = only ? people.filter(isTodo) : people;
      var tid = 'fam-' + esc(f.id);
      html += '<section class="fam" aria-labelledby="' + tid + '"><h2 id="' + tid + '">' + esc(f.nom) + '</h2>' +
        '<p class="fam-meta"><span><strong>' + c.oui + '</strong> présents</span><span><strong>' + c.incertain + '</strong> pas encore sûrs</span>' +
        '<span><strong>' + c.non + '</strong> absents</span><span><strong>' + c.none + '</strong> sans réponse</span>' +
        '<span>Appareil à raclette : <strong>' + app + '</strong></span></p>';
      if (!shown.length) {
        html += '<p class="muted">Personne à relancer dans cette famille.</p></section>';
        return;
      }
      html += '<div class="table-wrap" tabindex="0" role="region" aria-label="Réponses de ' + esc(f.nom) + '"><table>' +
        '<thead><tr><th scope="col">Prénom</th><th scope="col">Présence</th><th scope="col">Raclette</th><th scope="col" class="num">Huîtres</th>' +
        '<th scope="col">Foie gras</th><th scope="col">Saumon</th><th scope="col">Apéro</th><th scope="col">Vin</th><th scope="col">Dessert</th><th scope="col">Mis à jour</th></tr></thead><tbody>';
      shown.forEach(function (p) {
        var r = rowOf(p.id), s = statusOf(p);
        var type = p.type === 'enfant' ? ' <span class="na">(enfant)</span>' : '';
        var pill = '<span class="pill" data-s="' + s + '">' + PRES[s] + '</span>';
        var na = function (t) { return '<td class="na">' + t + '</td>'; };
        html += '<tr><th scope="row">' + esc(p.prenom) + type + '</th><td>' + pill + '</td>';
        if (!r) {
          html += '<td class="na" colspan="7">Pas de réponse enregistrée</td><td></td>';
        } else if (r.presence === 'non') {
          html += '<td class="na" colspan="7">Sans objet</td><td>' + esc(fmtDate(parseMaj(r.maj))) + '</td>';
        } else {
          html += '<td>' + esc(raclette(r)) + '</td><td class="num">' + (Number(r.huitres) || 0) + '</td><td>' + (Number(r.foieGras) > 0 ? 'Oui' : 'Non') + '</td>' +
            '<td>' + (r.saumon === 'oui' ? 'Oui' : 'Non') + '</td><td>' + esc(aperoText(r)) + '</td><td>' + esc(r.vin == null ? (p.type === 'enfant' ? 'Aucun' : 'Non renseigné') : (r.vin.length ? r.vin.map(function (t) { return t === 'Oui' ? 'Oui, type non précisé' : t; }).join(', ') : 'Aucun')) + '</td><td>' + esc(dessertText(r)) + '</td><td>' + esc(fmtDate(parseMaj(r.maj))) + '</td>';
        }
        html += '</tr>';
      });
      html += '</tbody></table></div></section>';
    });
    $('#families').innerHTML = html;
    renderSummary(all);
  }

  /* Onglet Courses */

  function aggregate(includeUncertain) {
    var a = { n: 0, petite: 0, grosse: 0, g: 0, types: {}, acc: {}, h6: 0, h12: 0, huitres: 0, foie: 0, saumon: 0, apero: {}, vin: {}, dessert: {}, aperoAutre: [], dessertAutre: [] };
    var inc = function (o, k) { o[k] = (o[k] || 0) + 1; };
    state.guests.familles.forEach(function (f) {
      peopleOf(f).forEach(function (p) {
        var r = rowOf(p.id);
        if (!r) { return; }
        if (!(r.presence === 'oui' || (includeUncertain && r.presence === 'incertain'))) { return; }
        a.n++;
        if (r.raclette === '100 g') { a.petite++; a.g += 100; }
        if (r.raclette === '200 g') { a.grosse++; a.g += 200; }
        if (r.raclette === '100 g' || r.raclette === '200 g') {
          (r.typeRaclette || []).forEach(function (t) { inc(a.types, t); });
          (r.accessoires || []).forEach(function (t) { inc(a.acc, t); });
        }
        var h = Number(r.huitres) || 0;
        if (h === 6) { a.h6++; }
        if (h === 12) { a.h12++; }
        a.huitres += h;
        if (Number(r.foieGras) > 0) { a.foie++; }
        if (r.saumon === 'oui') { a.saumon++; }
        (r.apero || []).forEach(function (t) { inc(a.apero, t); });
        (r.vin || []).forEach(function (t) { inc(a.vin, t); });
        (r.dessert || []).forEach(function (t) { inc(a.dessert, t); });
        var who = p.prenom + ', ' + f.nom + (r.presence === 'incertain' ? ', pas encore sûr' : '');
        if (r.aperoAutre) { a.aperoAutre.push(r.aperoAutre + ' (' + who + ')'); }
        if (r.dessertAutre) { a.dessertAutre.push(r.dessertAutre + ' (' + who + ')'); }
      });
    });
    return a;
  }

  function buildCourses() {
    var m = state.menu, c = aggregate(false), p = aggregate(true), cats = [];
    var add = function (title, rows) { cats.push({ title: title, rows: rows }); };
    var line = function (label, unit, fc, fp) { return { label: label, unit: unit, conf: fc, pot: fp }; };
    var each = function (names, key, prefix, unit) {
      return names.map(function (t) { return line((prefix || '') + t, unit || 'personnes', c[key][t] || 0, p[key][t] || 0); });
    };
    add('Raclette', [
      line('Petites portions (100 g)', 'portions', c.petite, p.petite),
      line('Grosses portions (200 g)', 'portions', c.grosse, p.grosse),
      line('Raclette, total', 'kg', c.g / 1000, p.g / 1000)
    ].concat(each(m.raclette.types, 'types', 'Type : ')).concat(each(m.raclette.accessoires, 'acc', 'Accessoire : ')));
    add('Huîtres', [
      line('Personnes à 6 huîtres', 'personnes', c.h6, p.h6),
      line('Personnes à 12 huîtres', 'personnes', c.h12, p.h12),
      line('Huîtres, total', 'pièces', c.huitres, p.huitres),
      line('Huîtres, total', 'douzaines', c.huitres / 12, p.huitres / 12)
    ]);
    add('Foie gras', [line('Personnes qui en veulent', 'personnes', c.foie, p.foie)]);
    add('Saumon', [line('Personnes qui en veulent', 'personnes', c.saumon, p.saumon)]);
    add('Apéro', each(m.apero.boissons.concat(m.apero.softs), 'apero'));
    add('Vin au repas', each(m.vin, 'vin'));
    add('Desserts', each(m.dessert, 'dessert'));
    return { cats: cats, c: c, p: p };
  }

  function appareils() {
    return state.guests.familles.map(function (f) {
      var r = famRow(f.id);
      var t = r && r.appareil ? (r.appareil === 'oui' ? 'Oui' + (r.qui ? ', apporté par ' + r.qui : '') : 'Non') : 'Pas de réponse';
      return { famille: f.nom, text: t, oui: !!(r && r.appareil === 'oui') };
    });
  }

  function renderCourses() {
    var d = buildCourses(), html = '';
    html += '<p class="fam-meta"><span><strong>' + d.c.n + '</strong> personnes présentes</span><span><strong>' + d.p.n + '</strong> avec les pas sûrs</span></p>';
    d.cats.forEach(function (cat, i) {
      html += '<section class="cat" aria-labelledby="cat-' + i + '"><h3 id="cat-' + i + '">' + esc(cat.title) + '</h3><div class="table-wrap" tabindex="0" role="region" aria-label="' + esc(cat.title) + '"><table>' +
        '<thead><tr><th scope="col">Produit</th><th scope="col">Unité</th><th scope="col" class="num">Confirmés</th><th scope="col" class="num">Avec les pas sûrs</th></tr></thead><tbody>' +
        cat.rows.map(function (r) { return '<tr><th scope="row">' + esc(r.label) + '</th><td>' + esc(r.unit) + '</td><td class="num">' + n2(r.conf) + '</td><td class="num">' + n2(r.pot) + '</td></tr>'; }).join('') +
        '</tbody></table></div></section>';
    });
    var ap = appareils(), nbAp = ap.filter(function (x) { return x.oui; }).length;
    html += '<section class="cat" aria-labelledby="cat-app"><h3 id="cat-app">Appareils à raclette promis : ' + nbAp + ' sur ' + ap.length + ' familles</h3><ul class="list-plain">' +
      ap.map(function (x) { return '<li>' + esc(x.famille) + ' : ' + esc(x.text) + '</li>'; }).join('') + '</ul></section>';
    var free = function (id, title, arr) {
      return '<section class="cat" aria-labelledby="' + id + '"><h3 id="' + id + '">' + title + '</h3>' +
        (arr.length ? '<ul class="list-plain">' + arr.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '<p class="muted">Aucune demande.</p>') + '</section>';
    };
    html += free('cat-aa', 'Autres boissons à préciser', d.p.aperoAutre) + free('cat-da', 'Autres desserts à préciser', d.p.dessertAutre);
    $('#courses').innerHTML = html;
  }

  /* Exports */

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) { s = "'" + s; }
    return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function download(name, rows) {
    var csv = '﻿' + rows.map(function (r) { return r.map(csvCell).join(';'); }).join('\r\n');
    var url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function today() { return new Date().toISOString().slice(0, 10); }
  function say(msg, kind) { var s = $('#export-status'); s.textContent = msg; s.className = 'status' + (kind ? ' ' + kind : ''); }

  function shoppingRows() {
    var d = buildCourses(), rows = [['Catégorie', 'Produit', 'Unité', 'Confirmés', 'Avec les pas sûrs']];
    d.cats.forEach(function (cat) {
      cat.rows.forEach(function (r) { if (r.pot > 0) { rows.push([cat.title, r.label, r.unit, n2(r.conf), n2(r.pot)]); } });
    });
    appareils().forEach(function (x) { rows.push(['Appareils à raclette', x.famille, '', x.text, '']); });
    d.p.aperoAutre.forEach(function (t) { rows.push(['À préciser', 'Autre boisson : ' + t, '', '', '']); });
    d.p.dessertAutre.forEach(function (t) { rows.push(['À préciser', 'Autre dessert : ' + t, '', '', '']); });
    return rows;
  }

  function exportShopping() {
    download('liste-de-courses-noel-' + today() + '.csv', shoppingRows());
    say('Liste téléchargée.', 'ok');
  }

  function copyShopping() {
    var rows = shoppingRows().slice(1), cur = '', out = ['Liste de courses, repas de Noël (' + today() + ')'];
    rows.forEach(function (r) {
      if (r[0] !== cur) { cur = r[0]; out.push('', cur); }
      if (r[0] === 'Appareils à raclette') { out.push('- ' + r[1] + ' : ' + r[3]); }
      else if (r[0] === 'À préciser') { out.push('- ' + r[1]); }
      else { out.push('- ' + r[1] + ' : ' + r[4] + ' ' + r[2] + (r[3] !== r[4] ? ' (confirmés : ' + r[3] + ')' : '')); }
    });
    var text = out.join('\n');
    var done = function () { say('Liste copiée.', 'ok'); };
    var fail = function () { say('Erreur : copie impossible. Utilisez le téléchargement CSV.', 'error'); };
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done, fail); } else { fail(); }
  }

  function exportAnswers() {
    var rows = [['Famille', 'Prénom', 'Type', 'Présence', 'Raclette', 'Types', 'Accessoires', 'Huîtres', 'Foie gras', 'Saumon', 'Apéro', 'Autre boisson', 'Vin', 'Dessert', 'Autre dessert', 'Mis à jour']];
    state.guests.familles.forEach(function (f) {
      peopleOf(f).forEach(function (p) {
        var r = rowOf(p.id), s = statusOf(p);
        if (!r) { rows.push([f.nom, p.prenom, p.type, PRES.none]); return; }
        rows.push([f.nom, p.prenom, p.type, PRES[s], r.raclette, list(r.typeRaclette), list(r.accessoires), r.huitres, Number(r.foieGras) > 0 ? 'Oui' : 'Non', r.saumon,
          list(r.apero), r.aperoAutre || '', list(r.vin || []), list(r.dessert), r.dessertAutre || '', fmtDate(parseMaj(r.maj))]);
      });
    });
    download('reponses-noel-' + today() + '.csv', rows);
  }

  /* Rafraîchissement */

  function render() { renderFamilies(); renderCourses(); }

  function refresh() {
    return apiGet().then(function (data) {
      state.people = data.people || [];
      state.familles = data.familles || [];
      state.lastOk = new Date();
      $('#load-error').hidden = true;
      $('#updated').textContent = 'Mis à jour à ' + state.lastOk.toLocaleTimeString('fr-FR') + ', actualisation automatique toutes les ' + (POLL_MS / 1000) + ' s';
      render();
    }).catch(function () {
      $('#load-error').hidden = false;
      $('#load-error-text').textContent = 'Impossible d’actualiser les réponses' + (state.lastOk ? ' (dernière mise à jour à ' + state.lastOk.toLocaleTimeString('fr-FR') + ')' : '') + '. Les dernières données reçues restent affichées.';
    });
  }

  function startPolling() {
    clearInterval(state.timer);
    state.timer = setInterval(function () { if (document.visibilityState === 'visible') { refresh(); } }, POLL_MS);
  }

  /* Onglets */

  function selectTab(id, focus) {
    ['reponses', 'courses'].forEach(function (k) {
      var on = k === id, t = $('#tab-' + k);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      $('#panel-' + k).hidden = !on;
      if (on && focus) { t.focus(); }
    });
  }

  function bind() {
    var tabs = ['reponses', 'courses'];
    tabs.forEach(function (k, i) {
      var t = $('#tab-' + k);
      t.addEventListener('click', function () { selectTab(k, false); });
      t.addEventListener('keydown', function (e) {
        var j = i;
        if (e.key === 'ArrowRight') { j = (i + 1) % tabs.length; }
        else if (e.key === 'ArrowLeft') { j = (i + tabs.length - 1) % tabs.length; }
        else if (e.key === 'Home') { j = 0; }
        else if (e.key === 'End') { j = tabs.length - 1; }
        else { return; }
        e.preventDefault();
        selectTab(tabs[j], true);
      });
    });
    $('#refresh').addEventListener('click', refresh);
    $('#only-todo').addEventListener('change', renderFamilies);
    $('#export-csv').addEventListener('click', exportShopping);
    $('#copy-list').addEventListener('click', copyShopping);
    $('#export-answers').addEventListener('click', exportAnswers);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { refresh(); } });
  }

  function init() {
    Promise.all([getJSON('../menu.json'), getJSON('../guests.json')]).then(function (r) {
      state.menu = r[0]; state.guests = r[1];
      $('#demo-banner').hidden = !!API_URL;
      bind();
      return refresh().then(startPolling);
    }).catch(function (err) {
      $('#families').innerHTML = '<p class="notice notice-error" role="alert"><span>Les données du menu n’ont pas pu être chargées. Rechargez la page. (' + esc(String(err && err.message || err)) + ')</span></p>';
    });
  }

  init();
})();
