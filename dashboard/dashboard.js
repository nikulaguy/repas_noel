(function () {
  'use strict';

  var API_URL = (window.CONFIG && window.CONFIG.API_URL) || '';
  var DEMO_KEY = 'noel-demo-v1';
  var POLL_MS = 15000;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }

  var state = { menu: null, guests: null, people: [], familles: [], lastOk: null, timer: null, cou: { done: [], prix: {} } };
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

  /* Onglet Courses : quantités à acheter (estimations) */

  var HYP = {
    painT: 2, echDz: 1, vinaigreDz: 8, citronDz: 1, citronSaumon: 0.25, selG: 1, gateauxG: 30, tomateG: 50, carotteG: 50, concombreG: 50, charcT: 4, patateG: 300, cornichonG: 30, oeuf: 1, foieG: 50, saumonG: 60,
    verres: 2, clVin: 12, clRhum: 4, clCassis: 2, citron: 0.5, clSoft: 25, clVinRepas: 25,
    btlVin: 75, btlSpirit: 70, btlSoft: 150,
    dessert: { 'Mandarine': [2, 'pièce'], 'Litchi': [5, 'pièce'], 'Mousse au chocolat': [1, 'portion'], 'Financier': [1, 'pièce'] }
  };
  var NON_CHARC = ['Cornichon', 'Œuf'];
  var NO_ANSWER = ['non', 'rien', 'aucun', 'aucune', 'ras', 'x', 'nan', 'no'];
  var STOP = ['du', 'de', 'des', 'd', 'la', 'le', 'les', 'l', 'un', 'une', 'au', 'aux', 'a', 'en', 'avec', 'et', 'ou', 'pour', 'sans', 'svp', 'plutot', 'aussi'];
  var SYN = { cola: 'coca', gazeuse: 'petillante', gazeux: 'petillante', petillant: 'petillante', financiers: 'financier', clementine: 'mandarine', litchis: 'litchi', lychee: 'litchi', lychees: 'litchi' };

  function tokens(s) {
    var t = String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/(.)\1{2,}/g, '$1').replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
    var out = [];
    t.forEach(function (w) {
      if (!w || STOP.indexOf(w) >= 0) { return; }
      if (w.length > 3 && /[sx]$/.test(w)) { w = w.slice(0, -1); }
      w = SYN[w] || w;
      if (out.indexOf(w) < 0) { out.push(w); }
    });
    return out.sort();
  }
  function lev(a, b) {
    var prev = [], i, j;
    for (j = 0; j <= b.length; j++) { prev[j] = j; }
    for (i = 1; i <= a.length; i++) {
      var cur = [i];
      for (j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); }
      prev = cur;
    }
    return prev[b.length];
  }
  function similar(ta, tb) {
    if (!ta.length || !tb.length) { return false; }
    var a = ta.join(' '), b = tb.join(' ');
    if (a === b) { return true; }
    var len = Math.max(a.length, b.length), thr = len <= 4 ? 0 : len <= 7 ? 1 : len <= 12 ? 2 : 3;
    if (lev(a, b) <= thr) { return true; }
    var sub = function (x, y) { return x.length && x.every(function (w) { return y.indexOf(w) >= 0; }) && x.join('').length >= 4; };
    return sub(ta, tb) || sub(tb, ta);
  }
  function splitFree(s) {
    return String(s || '').split(/[,;\/\n+]| et | ou /i).map(function (x) { return x.replace(/[?!()]/g, ' ').replace(/\s+/g, ' ').replace(/^(ou|et)\s+/i, '').trim(); }).filter(function (x) {
      return x && NO_ANSWER.indexOf(x.toLowerCase()) < 0;
    });
  }

  function aggregate(includeUncertain) {
    var m = state.menu;
    var a = { n: 0, rac: {}, racSans: 0, racTot: 0, racN: 0, acc: {}, accPers: {}, h: 0, foie: 0, saumon: 0, apero: {}, vinCl: {}, vinSans: 0, dessert: {}, aperoFree: [], dessertFree: [] };
    var inc = function (o, k, v) { o[k] = (o[k] || 0) + (v == null ? 1 : v); };
    var menuTok = function (arr) { return arr.map(function (t) { return { name: t, tok: tokens(t) }; }); };
    var aperoMenu = menuTok(m.apero.boissons.concat(m.apero.softs)), dessertMenu = menuTok(m.dessert);
    var addFree = function (txt, menuList, bucket, free, ticked, who) {
      splitFree(txt).forEach(function (item) {
        var tk = tokens(item), hit = null;
        menuList.forEach(function (mi) { if (!hit && similar(tk, mi.tok)) { hit = mi.name; } });
        if (hit) { if (ticked.indexOf(hit) < 0) { inc(bucket, hit); } }
        else if (tk.length) { free.push({ text: item, tok: tk, who: who }); }
      });
    };
    state.guests.familles.forEach(function (f) {
      peopleOf(f).forEach(function (p) {
        var r = rowOf(p.id);
        if (!r) { return; }
        if (!(r.presence === 'oui' || (includeUncertain && r.presence === 'incertain'))) { return; }
        a.n++;
        var g = r.raclette === '100 g' ? 100 : r.raclette === '200 g' ? 200 : 0;
        if (g) {
          a.racTot += g; a.racN++;
          var ty = r.typeRaclette || [];
          if (ty.length) { ty.forEach(function (t) { inc(a.rac, t, g / ty.length); }); } else { a.racSans += g; }
          var ac = r.accessoires || [], ch = ac.filter(function (t) { return NON_CHARC.indexOf(t) < 0; });
          ac.forEach(function (t) {
            inc(a.accPers, t);
            if (t === 'Cornichon') { inc(a.acc, t, HYP.cornichonG); }
            else if (t === 'Œuf') { inc(a.acc, t, HYP.oeuf); }
            else { inc(a.acc, t, HYP.charcT / ch.length); }
          });
        }
        a.h += Number(r.huitres) || 0;
        if (Number(r.foieGras) > 0) { a.foie++; }
        if (r.saumon === 'oui') { a.saumon++; }
        var ap = r.apero || [], de = r.dessert || [];
        ap.forEach(function (t) { inc(a.apero, t); });
        de.forEach(function (t) { inc(a.dessert, t); });
        var who = p.prenom + (r.presence === 'incertain' ? ' (pas encore sûr)' : '');
        var unc = r.presence === 'incertain';
        var v = r.vin;
        if (v && v.length) {
          var ty2 = v.filter(function (t) { return t !== 'Oui'; });
          if (ty2.length) { ty2.forEach(function (t) { inc(a.vinCl, t, HYP.clVinRepas / ty2.length); }); } else { a.vinSans += HYP.clVinRepas; }
        }
        var nf = a.aperoFree.length, nd = a.dessertFree.length;
        addFree(r.aperoAutre, aperoMenu, a.apero, a.aperoFree, ap, who);
        addFree(r.dessertAutre, dessertMenu, a.dessert, a.dessertFree, de, who);
        for (; nf < a.aperoFree.length; nf++) { a.aperoFree[nf].unc = unc; }
        for (; nd < a.dessertFree.length; nd++) { a.dessertFree[nd].unc = unc; }
      });
    });
    return a;
  }

  function clusters(entriesC, entriesP) {
    var cl = [];
    entriesP.forEach(function (e) {
      var hit = cl.filter(function (c) { return similar(e.tok, c.tok); })[0];
      if (!hit) { hit = { tok: e.tok, texts: [], conf: 0, pot: 0 }; cl.push(hit); }
      hit.texts.push(e.text); hit.pot++;
      if (!e.unc) { hit.conf++; }
    });
    return cl.map(function (c) {
      var count = {}, best = c.texts[0];
      c.texts.forEach(function (t) { var k = t.toLowerCase(); count[k] = (count[k] || 0) + 1; if (count[k] > (count[best.toLowerCase()] || 0)) { best = t; } });
      var label = best.charAt(0).toUpperCase() + best.slice(1);
      var uniq = c.texts.filter(function (t, i) { return c.texts.indexOf(t) === i; });
      return { label: label, conf: c.conf, pot: c.pot, saisies: uniq };
    });
  }

  var F = {
    g: function (v) { return v >= 1000 ? n2(Math.round(v / 10) / 100) + ' kg' : n2(Math.round(v)) + ' g'; },
    pcs: function (one, many) { return function (v) { var n = Math.ceil(v - 1e-9); return n2(n) + ' ' + (n > 1 ? many : one); }; },
    cl: function (v) { return n2(Math.ceil(v - 1e-9)) + ' cl'; },
    kg: function (v) { return n2(Math.ceil(v / 100 - 1e-9) / 10) + ' kg'; },
    litres: function (v) { return '≈ ' + n2(Math.round(v / 10) / 10) + ' L'; },
    huitres: function (v) { return n2(v) + ' (' + n2(Math.round(v / 12 * 10) / 10) + ' douzaines)'; }
  };

  function buildCourses() {
    var m = state.menu, c = aggregate(false), p = aggregate(true), cats = [];
    var H = HYP, pl = function (n, one, many) { return n + ' ' + (n > 1 ? many : one); }, add = function (title, rows) { rows = rows.filter(function (r) { return r.pot > 1e-9; }); cats.push({ title: title, rows: rows }); };
    var line = function (label, cv, pv, fmt, note) { return { label: label, conf: cv || 0, pot: pv || 0, fmt: fmt, note: note || '' }; };
    var V = function (a, k) { return (a.apero[k] || 0) * H.verres; };
    var bt = function (cl, one, many) { return function (v) { var n = Math.ceil(v / cl - 1e-9); return n2(n) + ' ' + (n > 1 ? many : one); }; };
    var btlVin = bt(H.btlVin, 'bouteille de 75 cl', 'bouteilles de 75 cl');
    var btlSoft = bt(H.btlSoft, 'bouteille de 1,5 L', 'bouteilles de 1,5 L');
    var btlSpirit = bt(H.btlSpirit, 'bouteille de 70 cl', 'bouteilles de 70 cl');

    var fro = m.raclette.types.map(function (t) {
      return line('Raclette ' + t.toLowerCase(), c.rac[t], p.rac[t], F.g, 'Portions de 100 g ou 200 g, réparties entre les types choisis par chaque personne');
    });
    fro.push(line('Raclette, type non précisé', c.racSans, p.racSans, F.g, 'Portions de personnes sans type choisi'));
    fro.push(line('Raclette, total', c.racTot, p.racTot, F.g, 'Somme des portions de 100 g et 200 g'));
    add('Fromage', fro);

    var accRows = m.raclette.accessoires.map(function (t) {
      var np = p.accPers[t] || 0;
      if (t === 'Cornichon') { return line('Cornichons', c.acc[t], p.acc[t], F.g, pl(np, 'personne', 'personnes') + ' × ' + H.cornichonG + ' g'); }
      if (t === 'Œuf') { return line('Œufs', c.acc[t], p.acc[t], F.pcs('œuf', 'œufs'), pl(np, 'personne', 'personnes') + ' × ' + H.oeuf + ' œuf'); }
      return line(t, c.acc[t], p.acc[t], F.pcs('tranche', 'tranches'), pl(np, 'personne', 'personnes') + ', ' + H.charcT + ' tranches de charcuterie par personne réparties entre ses choix');
    });
    accRows.push(line('Pommes de terre', c.racN * H.patateG, p.racN * H.patateG, F.kg, pl(p.racN, 'personne', 'personnes') + ' avec raclette × ' + H.patateG + ' g'));
    add('Charcuterie et accompagnements', accRows);

    add('Huîtres', [line('Huîtres', c.h, p.h, F.huitres, 'Total des 6 ou 12 huîtres demandées')]);
    add('Foie gras et saumon', [
      line('Foie gras', c.foie * H.foieG, p.foie * H.foieG, F.g, pl(p.foie, 'personne', 'personnes') + ' × ' + H.foieG + ' g'),
      line('Saumon', c.saumon * H.saumonG, p.saumon * H.saumonG, F.g, pl(p.saumon, 'personne', 'personnes') + ' × ' + H.saumonG + ' g')
    ]);

    var dz = function (a) { return a.h / 12; };
    add('Pain, assaisonnements et sauce', [
      line('Pain de mie (toasts de foie gras)', c.foie * H.painT, p.foie * H.painT, F.pcs('tranche', 'tranches'), pl(p.foie, 'personne', 'personnes') + ' × ' + H.painT + ' tranches'),
      line('Échalotes (sauce des huîtres)', dz(c) * H.echDz, dz(p) * H.echDz, F.pcs('échalote', 'échalotes'), n2(Math.round(dz(p) * 10) / 10) + ' douzaines × ' + H.echDz + ' échalote'),
      line('Vinaigre de vin rouge (sauce des huîtres)', dz(c) * H.vinaigreDz, dz(p) * H.vinaigreDz, F.cl, n2(Math.round(dz(p) * 10) / 10) + ' douzaines × ' + H.vinaigreDz + ' cl'),
      line('Citrons jaunes (huîtres et saumon)', dz(c) * H.citronDz + c.saumon * H.citronSaumon, dz(p) * H.citronDz + p.saumon * H.citronSaumon, F.pcs('citron', 'citrons'), n2(Math.round(dz(p) * 10) / 10) + ' douzaines × ' + H.citronDz + ' citron, ' + pl(p.saumon, 'personne', 'personnes') + ' saumon × ' + n2(H.citronSaumon) + ' citron'),
      line('Fleur de sel', c.n * H.selG, p.n * H.selG, F.g, p.n + ' personnes × ' + H.selG + ' g')
    ]);
    add('Gâteaux apéro et crudités', [
      line('Gâteaux apéro', c.n * H.gateauxG, p.n * H.gateauxG, F.g, p.n + ' personnes × ' + H.gateauxG + ' g'),
      line('Tomates cerises', c.n * H.tomateG, p.n * H.tomateG, F.g, p.n + ' personnes × ' + H.tomateG + ' g'),
      line('Carottes', c.n * H.carotteG, p.n * H.carotteG, F.g, p.n + ' personnes × ' + H.carotteG + ' g'),
      line('Concombre', c.n * H.concombreG, p.n * H.concombreG, F.g, p.n + ' personnes × ' + H.concombreG + ' g')
    ]);

    var apRows = [];
    var kir = function (a) { return V(a, 'Kir'); };
    apRows.push(line('Crème de cassis (Kir)', kir(c) * H.clCassis, kir(p) * H.clCassis, btlSpirit, pl(p.apero['Kir'] || 0, 'demande', 'demandes') + ' × ' + H.verres + ' verres × ' + H.clCassis + ' cl'));
    apRows.push(line('Champagne ou mousseux (soupe champenoise)', V(c, 'Soupe champenoise') * H.clVin, V(p, 'Soupe champenoise') * H.clVin, btlVin, pl(p.apero['Soupe champenoise'] || 0, 'demande', 'demandes') + ' × ' + H.verres + ' verres × ' + H.clVin + ' cl'));
    apRows.push(line('Rhum (Ti Punch)', V(c, 'Ti Punch') * H.clRhum, V(p, 'Ti Punch') * H.clRhum, btlSpirit, pl(p.apero['Ti Punch'] || 0, 'demande', 'demandes') + ' × ' + H.verres + ' verres × ' + H.clRhum + ' cl'));
    apRows.push(line('Citrons verts (Ti Punch)', V(c, 'Ti Punch') * H.citron, V(p, 'Ti Punch') * H.citron, F.pcs('citron vert', 'citrons verts'), n2(H.citron) + ' citron par verre'));
    m.apero.softs.forEach(function (t) {
      apRows.push(line(t, V(c, t) * H.clSoft, V(p, t) * H.clSoft, btlSoft, pl(p.apero[t] || 0, 'demande', 'demandes') + ' × ' + H.verres + ' verres × ' + H.clSoft + ' cl'));
    });
    add('Boissons de l’apéro', apRows);

    var vinRows = m.vin.map(function (t) {
      var extraC = t === 'Blanc' ? kir(c) * H.clVin : t === 'Rosé' ? V(c, 'Rosé') * H.clVin : 0;
      var extraP = t === 'Blanc' ? kir(p) * H.clVin : t === 'Rosé' ? V(p, 'Rosé') * H.clVin : 0;
      var note = 'Repas : ' + n2(Math.round(p.vinCl[t] || 0)) + ' cl (' + H.clVinRepas + ' cl par personne, répartis entre ses choix)';
      if (extraP) { note += ' + apéro : ' + n2(extraP) + ' cl (' + (t === 'Blanc' ? 'Kir' : 'Rosé') + ', ' + H.verres + ' verres × ' + H.clVin + ' cl par demande)'; }
      return line('Vin ' + t.toLowerCase(), (c.vinCl[t] || 0) + extraC, (p.vinCl[t] || 0) + extraP, btlVin, note);
    });
    vinRows.push(line('Vin, type non précisé', c.vinSans, p.vinSans, btlVin, 'Personnes qui veulent du vin sans avoir choisi de type'));
    add('Vins (repas et apéro)', vinRows);

    add('Desserts', m.dessert.map(function (t) {
      var q = H.dessert[t] || [1, 'portion'];
      return line(t, (c.dessert[t] || 0) * q[0], (p.dessert[t] || 0) * q[0], F.pcs(q[1], q[1] + 's'), pl(p.dessert[t] || 0, 'demande', 'demandes') + ' × ' + q[0] + ' ' + q[1] + (q[0] > 1 ? 's' : ''));
    }));

    var freeA = clusters(c.aperoFree, p.aperoFree).map(function (k) {
      return line('Autre boisson : ' + k.label, k.conf * H.verres * H.clSoft, k.pot * H.verres * H.clSoft, F.litres, pl(k.pot, 'demande', 'demandes') + ' × ' + H.verres + ' verres × ' + H.clSoft + ' cl. Saisies : ' + k.saisies.join(', ') + '. Produit et format à décider');
    });
    var freeD = clusters(c.dessertFree, p.dessertFree).map(function (k) {
      return line('Autre dessert : ' + k.label, k.conf, k.pot, F.pcs('portion', 'portions'), pl(k.pot, 'demande', 'demandes') + ' × 1 portion. Saisies : ' + k.saisies.join(', ') + '. Produit et format à décider');
    });
    add('Autres demandes (saisies libres regroupées)', freeA.concat(freeD));
    add('Ajouts manuels', rep.extras.map(function (x) {
      return { label: x.label, conf: x.qty, pot: x.qty, fmt: function (v) { return n2(v) + ' ' + x.unit; }, note: 'Ajout manuel' };
    }));
    return { cats: cats, c: c, p: p };
  }

  function hypotheses() {
    var H = HYP;
    return [
      'Raclette : portions de 100 g ou 200 g choisies, réparties à parts égales entre les types choisis.',
      'Charcuterie : ' + H.charcT + ' tranches par personne ayant choisi de la raclette, réparties entre ses charcuteries. Pommes de terre : ' + H.patateG + ' g par personne ayant choisi de la raclette, arrondi au dixième de kg supérieur. Cornichons : ' + H.cornichonG + ' g par personne. Œufs : ' + H.oeuf + ' par personne.',
      'Pain de mie : ' + H.painT + ' tranches par personne qui prend du foie gras. Sauce des huîtres : ' + H.echDz + ' échalote et ' + H.vinaigreDz + ' cl de vinaigre de vin rouge par douzaine. Citrons : ' + H.citronDz + ' par douzaine d’huîtres et ' + n2(H.citronSaumon) + ' par personne qui prend du saumon. Fleur de sel : ' + H.selG + ' g par personne présente.',
      'Gâteaux apéro : ' + H.gateauxG + ' g, tomates cerises, carottes et concombre : ' + H.tomateG + ' g chacun, par personne présente.',
      'Foie gras : ' + H.foieG + ' g par personne. Saumon : ' + H.saumonG + ' g par personne.',
      'Apéro : ' + H.verres + ' verres par boisson demandée. Verre de vin, mousseux ou rosé : ' + H.clVin + ' cl. Ti Punch : ' + H.clRhum + ' cl de rhum et ' + H.citron + ' citron vert. Kir : ' + H.clCassis + ' cl de crème de cassis en plus du vin blanc. Soft ou eau pétillante : ' + H.clSoft + ' cl.',
      'Vin au repas : ' + H.clVinRepas + ' cl par personne, répartis entre ses types choisis. Les kirs comptent dans le blanc, le rosé de l’apéro dans le rosé.',
      'Formats : vin et mousseux ' + H.btlVin + ' cl, rhum et crème de cassis ' + H.btlSpirit + ' cl, softs 1,5 L. Les bouteilles sont arrondies au-dessus.',
      'Desserts : Mandarine 2 pièces, Litchi 5 pièces, Mousse au chocolat 1 portion, Financier 1 pièce par demande. Les autres demandes comptent 1 portion.',
      'Saisies libres : regroupées quand l’orthographe est proche (accents, pluriels, fautes de frappe) ou rattachées au choix de la liste qui leur ressemble.'
    ];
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
      if (!cat.rows.length) { return; }
      html += '<section class="cat" aria-labelledby="cat-' + i + '"><h3 id="cat-' + i + '">' + esc(cat.title) + '</h3><div class="table-wrap" tabindex="0" role="region" aria-label="' + esc(cat.title) + '"><table>' +
        '<thead><tr><th scope="col">Produit</th><th scope="col" class="num">À acheter, confirmés</th><th scope="col" class="num">À acheter, avec les pas sûrs</th><th scope="col">Calcul</th></tr></thead><tbody>' +
        cat.rows.map(function (r) { return '<tr><th scope="row">' + esc(r.label) + '</th><td class="num">' + esc(r.conf > 1e-9 ? r.fmt(r.conf) : '0') + '</td><td class="num">' + esc(r.fmt(r.pot)) + '</td><td>' + esc(r.note) + '</td></tr>'; }).join('') +
        '</tbody></table></div></section>';
    });
    if (!d.cats.some(function (k) { return k.rows.length; })) { html += '<p class="muted">Aucune réponse de personne présente pour l’instant.</p>'; }
    var ap = appareils(), nbAp = ap.filter(function (x) { return x.oui; }).length;
    html += '<section class="cat" aria-labelledby="cat-app"><h3 id="cat-app">Appareils à raclette promis : ' + nbAp + ' sur ' + ap.length + ' familles</h3><ul class="list-plain">' +
      ap.map(function (x) { return '<li>' + esc(x.famille) + ' : ' + esc(x.text) + '</li>'; }).join('') + '</ul></section>';
    html += '<section class="cat" aria-labelledby="cat-hyp"><h3 id="cat-hyp">Hypothèses de calcul</h3><ul class="list-plain">' +
      hypotheses().map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></section>';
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
    var d = buildCourses(), rows = [['Catégorie', 'Produit', 'À acheter, confirmés', 'À acheter, avec les pas sûrs', 'Calcul']];
    d.cats.forEach(function (cat) {
      cat.rows.forEach(function (r) { rows.push([cat.title, r.label, r.conf > 1e-9 ? r.fmt(r.conf) : '0', r.fmt(r.pot), r.note]); });
    });
    appareils().forEach(function (x) { rows.push(['Appareils à raclette', x.famille, x.text, '', '']); });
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
      if (r[0] === 'Appareils à raclette') { out.push('- ' + r[1] + ' : ' + r[2]); }
      else { out.push('- ' + r[1] + ' : ' + r[3] + (r[2] !== r[3] ? ' (confirmés : ' + r[2] + ')' : '')); }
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

  /* Répartition des courses par famille */

  var REP_KEY = 'noel-repartition-v1';
  var REP_EXCL = ['calou', 'patou'];
  var KID_W = 0.5;
  var RAYONS = ['Fromagerie', 'Charcuterie', 'Poissonnerie', 'Vins et spiritueux', 'Boissons', 'Desserts', 'Épicerie et primeur'];
  var PRIX_CHARC = { 'Jambon blanc': 0.4, 'Jambon cru': 0.7, 'Copa': 0.6, 'Viande des Grisons': 0.9, 'Rosette': 0.5, 'Speck': 0.7 };
  var PRIX_RACLETTE = { 'nature': 18, 'fumée': 20, 'poivre': 20, 'truffe': 30 };
  var PRIX_DESSERT = { 'Mandarine': 0.4, 'Litchi': 0.3, 'Mousse au chocolat': 1.2, 'Financier': 0.8 };
  var TRASH = '<svg aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg>';
  var rep = { a: {}, init: false, inc: {}, extras: [], people: [] }, repCtx = { items: [], fams: [] }, repSig = '';

  try { var saved = JSON.parse(localStorage.getItem(REP_KEY)); if (saved && saved.a) { rep = saved; } } catch (e) { /* stockage indisponible */ }
  rep.inc = rep.inc || {}; rep.extras = rep.extras || []; rep.people = rep.people || [];
  function repSave() { try { localStorage.setItem(REP_KEY, JSON.stringify(rep)); } catch (e) { /* stockage indisponible */ } }
  function rnd(v, step) { var s = String(step), d = s.indexOf('.') < 0 ? 0 : s.split('.')[1].length; return Number(v.toFixed(d)); }
  function repSay(msg) { $('#rep-status').textContent = msg; }
  function eur(v) { return '≈ ' + n2(Math.round(v)) + ' €'; }
  var UNITS = ['unités', 'g', 'kg', 'cl', 'L', 'bouteilles', 'pièces', 'tranches', 'paquets', 'boîtes', 'sachets', 'portions', 'douzaines'];
  function qtxt(it, q) {
    var u = it.unit;
    if (q < 2) { u = u.replace(/^(\S+?)s\b/, '$1').replace(/ verts$/, ' vert'); }
    return n2(q) + ' ' + u;
  }

  /* Unité d'achat, pas, prix indicatif (en € par unité) et rayon. Null : exclu de la répartition */
  function repMeta(cat, label) {
    var l = label.toLowerCase(), k;
    if (cat === 'Huîtres' || label === 'Foie gras' || label === 'Raclette, total' || /^(Pain de mie|Échalotes|Vinaigre)/.test(label)) { return null; }
    if (cat === 'Fromage') {
      var pr = 20;
      for (k in PRIX_RACLETTE) { if (l.indexOf(k) >= 0) { pr = PRIX_RACLETTE[k]; } }
      return { unit: 'kg', div: 1000, step: 0.1, price: pr, rayon: 'Fromagerie' };
    }
    if (cat === 'Charcuterie et accompagnements') {
      if (label === 'Cornichons') { return { unit: 'g', div: 1, step: 50, price: 0.006, rayon: 'Épicerie et primeur' }; }
      if (label === 'Œufs') { return { unit: 'œufs', div: 1, step: 1, price: 0.3, rayon: 'Épicerie et primeur' }; }
      if (label === 'Pommes de terre') { return { unit: 'kg', div: 1000, step: 0.5, price: 1.5, rayon: 'Épicerie et primeur' }; }
      return { unit: 'tranches', div: 1, step: 1, price: PRIX_CHARC[label] || 0.6, rayon: 'Charcuterie' };
    }
    if (label === 'Saumon') { return { unit: 'g', div: 1, step: 50, price: 0.04, rayon: 'Poissonnerie' }; }
    if (/^Citrons jaunes/.test(label)) { return { unit: 'citrons', div: 1, step: 1, price: 0.4, rayon: 'Épicerie et primeur', special: 'citronSaumon', label: 'Citrons jaunes (saumon)' }; }
    if (label === 'Fleur de sel') { return { unit: 'g', div: 1, step: 5, price: 0.03, rayon: 'Épicerie et primeur' }; }
    if (cat === 'Gâteaux apéro et crudités') { return { unit: 'g', div: 1, step: 50, price: { 'Gâteaux apéro': 0.012, 'Tomates cerises': 0.007 }[label] || 0.002, rayon: 'Épicerie et primeur' }; }
    if (cat === 'Boissons de l’apéro') {
      if (/^Crème de cassis/.test(label)) { return { unit: 'bouteilles de 70 cl', div: 70, step: 1, price: 12, rayon: 'Vins et spiritueux' }; }
      if (/^Champagne/.test(label)) { return { unit: 'bouteilles de 75 cl', div: 75, step: 1, price: 12, rayon: 'Vins et spiritueux' }; }
      if (/^Rhum/.test(label)) { return { unit: 'bouteilles de 70 cl', div: 70, step: 1, price: 20, rayon: 'Vins et spiritueux' }; }
      if (/^Citrons verts/.test(label)) { return { unit: 'citrons verts', div: 1, step: 1, price: 0.4, rayon: 'Épicerie et primeur' }; }
      return { unit: 'bouteilles de 1,5 L', div: 150, step: 1, price: 2, rayon: 'Boissons' };
    }
    if (cat === 'Vins (repas et apéro)') { return { unit: 'bouteilles de 75 cl', div: 75, step: 1, price: 7, rayon: 'Vins et spiritueux' }; }
    if (cat === 'Desserts') { return { unit: label === 'Mousse au chocolat' ? 'portions' : 'pièces', div: 1, step: 1, price: PRIX_DESSERT[label] || 2, rayon: 'Desserts' }; }
    if (/^Autre boisson/.test(label)) { return { unit: 'L', div: 100, step: 0.5, price: 2, rayon: 'Boissons' }; }
    if (/^Autre dessert/.test(label)) { return { unit: 'portions', div: 1, step: 1, price: 3, rayon: 'Desserts' }; }
    return null;
  }

  function repItems() {
    var d = buildCourses(), items = [];
    d.cats.forEach(function (cat) {
      if (cat.title === 'Ajouts manuels') { return; }
      cat.rows.forEach(function (r) {
        var m = repMeta(cat.title, r.label);
        if (!m) { return; }
        var base = m.special === 'citronSaumon' ? d.p.saumon * HYP.citronSaumon : r.pot;
        var need = rnd(Math.ceil(base / m.div / m.step - 1e-9) * m.step, m.step);
        if (need > 0) { items.push({ key: r.label, label: m.label || r.label, unit: m.unit, step: m.step, price: m.price, rayon: m.rayon, need: need, free: /^Autres demandes/.test(cat.title) }); }
      });
    });
    rep.extras.forEach(function (x) {
      items.push({ key: 'extra:' + x.id, label: x.label, unit: x.unit, step: (/^(kg|L)$/.test(x.unit) || x.qty % 1 !== 0) ? 0.1 : 1, price: x.price > 0 ? x.price : 2, rayon: x.rayon, need: x.qty, extra: true });
    });
    return items;
  }

  function famStats(f) {
    var w = 0, n = 0, wAll = 0, nAll = 0;
    peopleOf(f).forEach(function (p) {
      var r = rowOf(p.id), k = p.type === 'enfant' ? KID_W : 1;
      wAll += k; nAll++;
      if (r && (r.presence === 'oui' || r.presence === 'incertain')) { n++; w += k; }
    });
    return { n: n, w: w, nAll: nAll, wAll: wAll };
  }
  function famIncluded(f) { var v = rep.inc[f.id]; return v == null ? REP_EXCL.indexOf(f.id) < 0 : !!v; }
  function repFams() {
    var out = [];
    state.guests.familles.forEach(function (f) {
      if (!famIncluded(f)) { return; }
      var st = famStats(f);
      if (st.w === 0 && rep.inc[f.id]) { out.push({ id: f.id, nom: f.nom, n: st.nAll, w: st.wAll }); }
      else if (st.w > 0) { out.push({ id: f.id, nom: f.nom, n: st.n, w: st.w }); }
    });
    rep.people.forEach(function (g) { out.push({ id: g.id, nom: g.nom, n: g.ad + g.en, w: g.ad + KID_W * g.en }); });
    return out;
  }

  function assignedOf(it, fams) {
    var a = rep.a[it.key] || {}, s = 0;
    fams.forEach(function (f) { s += a[f.id] || 0; });
    return rnd(s, it.step);
  }
  function valuesOf(items, fams) {
    var v = {};
    fams.forEach(function (f) { v[f.id] = 0; });
    items.forEach(function (it) { fams.forEach(function (f) { v[f.id] += ((rep.a[it.key] || {})[f.id] || 0) * it.price; }); });
    return v;
  }

  /* Attribue ce qui n'est pas encore attribué : on remplit d'abord les familles les moins servies,
     en regroupant les produits d'un même rayon chez la même famille et en évitant de couper les lignes. */
  function autoFill(items, fams) {
    var val = valuesOf(items, fams), target = {}, rays = {}, wsum = 0, total = 0;
    fams.forEach(function (f) { wsum += f.w; rays[f.id] = {}; });
    items.forEach(function (it) {
      total += it.free ? assignedOf(it, fams) * it.price : it.need * it.price;
      fams.forEach(function (f) { if (((rep.a[it.key] || {})[f.id] || 0) > 0) { rays[f.id][it.rayon] = 1; } });
    });
    fams.forEach(function (f) { target[f.id] = total * f.w / wsum; });
    items.filter(function (it) { return !it.free; }).sort(function (x, y) {
      return RAYONS.indexOf(x.rayon) - RAYONS.indexOf(y.rayon) || y.need * y.price - x.need * x.price;
    }).forEach(function (it) {
      var rem = rnd(it.need - assignedOf(it, fams), it.step), guard = 0;
      while (rem > it.step / 2 && guard++ < 80) {
        var best = null, bs = -Infinity;
        fams.forEach(function (f) {
          var s = target[f.id] - val[f.id] + (rays[f.id][it.rayon] ? 0.1 * target[f.id] : 0);
          if (s > bs) { bs = s; best = f; }
        });
        var deficit = target[best.id] - val[best.id], q;
        if (deficit <= 0 || rem * it.price <= deficit * 1.0) { q = rem; }
        else { q = Math.max(it.step, Math.floor(deficit / it.price / it.step + 1e-9) * it.step); }
        q = rnd(Math.min(q, rem), it.step);
        rep.a[it.key] = rep.a[it.key] || {};
        rep.a[it.key][best.id] = rnd((rep.a[it.key][best.id] || 0) + q, it.step);
        val[best.id] += q * it.price; rays[best.id][it.rayon] = 1; rem = rnd(rem - q, it.step);
      }
    });
  }

  function repMove(i, from, to) {
    var it = repCtx.items[i], a = rep.a[it.key] = rep.a[it.key] || {}, q;
    if (from) { q = a[from] || 0; delete a[from]; }
    else { q = rnd(it.need - assignedOf(it, repCtx.fams), it.step); }
    if (to && q > 0) { a[to] = rnd((a[to] || 0) + q, it.step); }
  }

  function famName(id) { return (repCtx.fams.filter(function (f) { return f.id === id; })[0] || {}).nom || ''; }
  function moveOptions(skip) {
    return '<option value="">Déplacer vers…</option>' + repCtx.fams.filter(function (f) { return f.id !== skip; }).map(function (f) {
      return '<option value="' + esc(f.id) + '">' + esc(f.nom) + '</option>';
    }).join('');
  }

  function renderRepart() {
    if (!state.guests || !state.menu) { return; }
    var items = repItems(), fams = repFams();
    repCtx = { items: items, fams: fams };
    if (!rep.init) { autoFill(items, fams); rep.init = true; repSave(); }
    var val = valuesOf(items, fams), wsum = 0, total = 0, html = '';
    fams.forEach(function (f) { wsum += f.w; });
    items.forEach(function (it) { total += it.free ? assignedOf(it, fams) * it.price : it.need * it.price; });

    html += '<div class="table-wrap" tabindex="0" role="region" aria-label="Équilibre de la répartition"><table><thead><tr><th scope="col">Famille</th><th scope="col" class="num">Personnes</th><th scope="col" class="num">Cible</th><th scope="col" class="num">Attribué</th><th scope="col" class="num">Écart</th></tr></thead><tbody>' +
      fams.map(function (f) {
        var t = total * f.w / wsum, e = val[f.id] - t;
        return '<tr><th scope="row">' + esc(f.nom) + '</th><td class="num">' + f.n + '</td><td class="num">' + eur(t) + '</td><td class="num">' + eur(val[f.id]) + '</td><td class="num">' + (e >= 0 ? '+' : '') + n2(Math.round(e)) + ' €</td></tr>';
      }).join('') + '</tbody></table></div>';

    html += '<div class="rep-grid">';
    fams.forEach(function (f) {
      var lines = '';
      items.forEach(function (it, i) {
        var q = (rep.a[it.key] || {})[f.id];
        if (!(q > 0)) { return; }
        lines += '<li class="rep-line" draggable="true" data-i="' + i + '" data-fam="' + esc(f.id) + '">' +
          '<span class="rep-name">' + esc(it.label) + '<small>' + esc(it.rayon) + ' · ' + eur(q * it.price) + '</small></span>' +
          '<label class="rep-qty"><span class="sr-only">Quantité de ' + esc(it.label) + ' pour ' + esc(f.nom) + '</span><input type="number" class="rep-q" min="0" step="' + it.step + '" value="' + q + '" inputmode="decimal"> <span aria-hidden="true">' + esc(it.unit) + '</span></label>' +
          '<select class="rep-move" aria-label="Déplacer ' + esc(it.label) + ' vers une autre famille">' + moveOptions(f.id) + '</select>' +
          '<button type="button" class="icon-btn" data-del aria-label="Retirer ' + esc(it.label) + ' de ' + esc(f.nom) + '">' + TRASH + '</button></li>';
      });
      html += '<section class="rep-card" data-fam="' + esc(f.id) + '" aria-labelledby="rep-h-' + esc(f.id) + '"><div class="rep-head"><h3 id="rep-h-' + esc(f.id) + '" tabindex="-1">' + esc(f.nom) + '</h3>' +
        '<button type="button" class="btn btn-secondary rep-export" data-print="' + esc(f.id) + '" aria-label="Exporter la liste de ' + esc(f.nom) + '">Exporter</button></div>' +
        '<p class="rep-meta">' + f.n + (f.n > 1 ? ' personnes' : ' personne') + ' · ' + eur(val[f.id]) + ' (cible ' + eur(total * f.w / wsum) + ')</p>' +
        (lines ? '<ul class="rep-list">' + lines + '</ul>' : '<p class="muted">Rien d’attribué.</p>') + '</section>';
    });

    var miss = '', extra = '', avail = '';
    items.forEach(function (it, i) {
      var d = rnd(it.need - assignedOf(it, fams), it.step);
      if (d > 0) {
        var row = '<li class="rep-line" draggable="true" data-i="' + i + '" data-fam=""><span class="rep-name">' + esc(it.label) + '<small>' + esc(it.rayon) + '</small></span>' +
          '<span class="rep-qty"><strong>' + esc(qtxt(it, d)) + '</strong></span>' +
          '<select class="rep-move" aria-label="Attribuer ' + esc(it.label) + ' à une famille">' + moveOptions('').replace('Déplacer vers…', 'Attribuer à…') + '</select></li>';
        if (it.free) { avail += row; } else { miss += row; }
      } else if (d < 0) {
        extra += '<li>' + esc(it.label) + ' : ' + esc(qtxt(it, -d)) + ' en trop (besoin ' + esc(qtxt(it, it.need)) + ')</li>';
      }
    });
    html += '<section class="rep-card rep-card-open" data-fam="" aria-labelledby="rep-h-none"><h3 id="rep-h-none" tabindex="-1">Non attribué</h3>' +
      (miss ? '<ul class="rep-list">' + miss + '</ul>' : '<p class="muted">Tout est attribué.</p>') +
      (avail ? '<h4>Autres demandes, à ajouter si besoin</h4><p class="muted">Saisies libres des invités, regroupées. Elles ne sont pas réparties automatiquement.</p><ul class="rep-list">' + avail + '</ul>' : '') +
      (extra ? '<h4>Quantités en trop</h4><ul class="list-plain">' + extra + '</ul>' : '') + '</section></div>';

    html += '<section class="cat" aria-labelledby="rep-hyp"><h3 id="rep-hyp">Règles de la répartition</h3><ul class="list-plain">' +
      '<li>Par défaut, Calou et Chouchou, Patou et Dom ne sont pas dans la répartition. Cochez-les dans « Familles et personnes dans la répartition » pour les ajouter, ou ajoutez d’autres personnes.</li>' +
      '<li>Huîtres, foie gras et leurs accompagnements (pain de mie, échalotes, vinaigre) sont exclus. Les citrons jaunes ne comptent que pour le saumon.</li>' +
      '<li>Poids de chaque famille : 1 par adulte et ' + n2(KID_W) + ' par enfant, personnes présentes et pas encore sûres. La cible de chaque famille est sa part du total en valeur.</li>' +
      '<li>La valeur utilise des prix indicatifs par produit, non sourcés, uniquement pour équilibrer. Les quantités à acheter sont celles de l’onglet Courses, colonne « avec les pas sûrs », arrondies à l’unité d’achat.</li>' +
      '<li>Le calcul automatique regroupe les produits d’un même rayon chez la même famille et évite de couper une ligne entre plusieurs familles.</li>' +
      '<li>Vos modifications sont enregistrées dans ce navigateur uniquement. Si les réponses changent, la différence apparaît dans « Non attribué » ou « Quantités en trop ».</li></ul></section>';

    $('#repart').innerHTML = html;
    renderPeople();
    fillFamSelects();
    repSig = JSON.stringify([items.map(function (i) { return [i.key, i.need]; }), fams.map(function (f) { return [f.id, f.w]; })]);
  }

  function repRefresh() {
    var el = document.activeElement;
    if (el && $('#repart').contains(el) && /INPUT|SELECT/.test(el.tagName)) { return; }
    var sig = '';
    try { sig = JSON.stringify([repItems().map(function (i) { return [i.key, i.need]; }), repFams().map(function (f) { return [f.id, f.w]; })]); } catch (e) { return; }
    if (sig !== repSig) { renderRepart(); }
  }

  function repLines() {
    var out = [];
    repCtx.fams.forEach(function (f) {
      repCtx.items.forEach(function (it) {
        var q = (rep.a[it.key] || {})[f.id];
        if (q > 0) { out.push([f.nom, it.label, q, it.unit, it.rayon, Math.round(q * it.price)]); }
      });
    });
    repCtx.items.forEach(function (it) {
      var d = rnd(it.need - assignedOf(it, repCtx.fams), it.step);
      if (d > 0 && !it.free) { out.push(['Non attribué', it.label, d, it.unit, it.rayon, Math.round(d * it.price)]); }
    });
    return out;
  }
  function exportRepart() {
    download('repartition-courses-noel-' + today() + '.csv', [['Famille', 'Produit', 'Quantité', 'Unité', 'Rayon', 'Prix indicatif (€)']].concat(repLines()));
    repSay('Répartition téléchargée.');
  }
  function copyRepart() {
    var cur = '', out = ['Répartition des courses, repas de Noël (' + today() + ')'], v = valuesOf(repCtx.items, repCtx.fams);
    repLines().forEach(function (r) {
      if (r[0] !== cur) {
        cur = r[0];
        var f = repCtx.fams.filter(function (x) { return x.nom === cur; })[0];
        out.push('', cur + (f ? ' (' + eur(v[f.id]) + ')' : ''));
      }
      out.push('- ' + r[1] + ' : ' + n2(r[2]) + ' ' + r[3]);
    });
    var text = out.join('\n');
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { repSay('Répartition copiée.'); }, function () {
      var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); repSay('Répartition copiée.'); } catch (e) { repSay('Copie impossible.'); }
      ta.remove();
    });
  }

  function bindRepart() {
    var box = $('#repart');
    function after(i, to, msg) {
      repSave(); renderRepart(); repSay(msg);
      var t = to != null && $('.rep-line[data-i="' + i + '"][data-fam="' + (to || '') + '"] input, .rep-line[data-i="' + i + '"][data-fam="' + (to || '') + '"] select', box);
      var h = $('.rep-card[data-fam="' + (to || '') + '"] h3', box);
      if (t) { t.focus(); } else if (h) { h.focus(); }
    }
    box.addEventListener('change', function (e) {
      var li = e.target.closest('.rep-line');
      if (!li) { return; }
      var i = Number(li.dataset.i), from = li.dataset.fam, it = repCtx.items[i];
      if (e.target.classList.contains('rep-q')) {
        var q = rnd(Math.max(0, Number(e.target.value) || 0), it.step);
        var a = rep.a[it.key] = rep.a[it.key] || {};
        if (q > 0) { a[from] = q; } else { delete a[from]; }
        after(i, q > 0 ? from : null, it.label + ' : ' + n2(q) + ' ' + it.unit + ' pour ' + famName(from) + '.');
      } else if (e.target.classList.contains('rep-move') && e.target.value) {
        var to = e.target.value;
        repMove(i, from, to);
        after(i, to, it.label + ' attribué à ' + famName(to) + '.');
      }
    });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-del]');
      if (!b) { return; }
      var li = b.closest('.rep-line'), i = Number(li.dataset.i);
      repMove(i, li.dataset.fam, null);
      after(i, null, repCtx.items[i].label + ' retiré, remis dans Non attribué.');
    });
    var drag = null;
    box.addEventListener('dragstart', function (e) {
      var li = e.target.closest && e.target.closest('.rep-line');
      if (!li) { return; }
      drag = { i: Number(li.dataset.i), from: li.dataset.fam };
      li.classList.add('is-dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', String(drag.i)); } catch (x) { /* ignore */ }
    });
    box.addEventListener('dragend', function () { drag = null; $$('.is-dragging, .is-over', box).forEach(function (n) { n.classList.remove('is-dragging', 'is-over'); }); });
    box.addEventListener('dragover', function (e) {
      var c = drag && e.target.closest('.rep-card');
      if (!c) { return; }
      e.preventDefault();
      $$('.is-over', box).forEach(function (n) { if (n !== c) { n.classList.remove('is-over'); } });
      c.classList.add('is-over');
    });
    box.addEventListener('drop', function (e) {
      var c = drag && e.target.closest('.rep-card');
      if (!c) { return; }
      e.preventDefault();
      var to = c.dataset.fam, d = drag;
      drag = null;
      if (to === d.from) { c.classList.remove('is-over'); return; }
      repMove(d.i, d.from, to || null);
      after(d.i, to, repCtx.items[d.i].label + (to ? ' attribué à ' + famName(to) + '.' : ' remis dans Non attribué.'));
    });
    $('#rep-fill').addEventListener('click', function () { autoFill(repCtx.items, repCtx.fams); repSave(); renderRepart(); repSay('Le non attribué a été réparti.'); });
    $('#rep-reset').addEventListener('click', function () {
      if (!window.confirm('Recalculer toute la répartition ? Vos modifications manuelles seront perdues.')) { return; }
      rep.a = {}; rep.init = true;
      autoFill(repCtx.items, repCtx.fams); repSave(); renderRepart(); repSay('Répartition recalculée.');
    });
    $('#rep-csv').addEventListener('click', exportRepart);
    $('#rep-copy').addEventListener('click', copyRepart);
  }

  /* Ajouts : produits, familles et personnes */

  function fillFamSelects() {
    var opts = '<option value="">Non attribué</option>' + repCtx.fams.map(function (f) { return '<option value="' + esc(f.id) + '">' + esc(f.nom) + '</option>'; }).join('');
    $$('select[name="fam"]').forEach(function (sel) { var v = sel.value; sel.innerHTML = opts; sel.value = v; if (sel.value !== v) { sel.value = ''; } });
  }
  function allUpdate() { renderCourses(); renderRepart(); }

  function extrasFormHTML() {
    return '<details class="add-box"><summary>Ajouter un produit à la liste de courses</summary>' +
      '<form class="add-form" data-extra-form novalidate>' +
      '<label>Produit<input type="text" name="label" required autocomplete="off"></label>' +
      '<label>Quantité<input type="number" name="qty" min="0" step="any" inputmode="decimal" required></label>' +
      '<label>Unité<select name="unit">' + UNITS.map(function (u) { return '<option>' + u + '</option>'; }).join('') + '</select></label>' +
      '<label>Rayon<select name="rayon">' + RAYONS.map(function (r) { return '<option' + (r === 'Épicerie et primeur' ? ' selected' : '') + '>' + esc(r) + '</option>'; }).join('') + '</select></label>' +
      '<label>Attribuer à<select name="fam"><option value="">Non attribué</option></select></label>' +
      '<label>Prix indicatif par unité, en € (facultatif)<input type="number" name="price" min="0" step="any" inputmode="decimal"></label>' +
      '<button type="submit" class="btn btn-primary">Ajouter</button>' +
      '<p class="status" role="status" aria-live="polite" data-form-msg></p></form>' +
      '<div class="extras-list"></div></details>';
  }
  function updateExtrasList() {
    var html = rep.extras.length ? '<h4>Produits ajoutés</h4><ul class="list-plain">' + rep.extras.map(function (x) {
      return '<li class="add-item"><span>' + esc(x.label) + ' : ' + esc(n2(x.qty)) + ' ' + esc(x.unit) + ' (' + esc(x.rayon) + ')</span><button type="button" class="btn btn-secondary" data-extra-del="' + esc(x.id) + '" aria-label="Supprimer ' + esc(x.label) + '">Supprimer</button></li>';
    }).join('') + '</ul>' : '';
    $$('.extras-list').forEach(function (el) { el.innerHTML = html; });
  }

  function peopleHTML() {
    var fams = state.guests ? state.guests.familles : [];
    return '<details class="add-box"><summary>Familles et personnes dans la répartition</summary>' +
      '<fieldset class="add-form"><legend>Familles prises en compte</legend>' + fams.map(function (f) {
        var st = famStats(f), on = famIncluded(f);
        return '<label class="choice"><input type="checkbox" data-inc="' + esc(f.id) + '"' + (on ? ' checked' : '') + '><span>' + esc(f.nom) + ' (' + st.n + ' présent' + (st.n > 1 ? 's' : '') + ')' + (on && st.w === 0 ? ', comptée avec tous ses membres' : '') + '</span></label>';
      }).join('') + '</fieldset>' +
      '<form class="add-form" data-people-form novalidate><p class="muted">Ajouter d’autres personnes qui participent aux courses.</p>' +
      '<label>Nom<input type="text" name="nom" required autocomplete="off"></label>' +
      '<label>Adultes<input type="number" name="ad" min="0" step="1" value="1" inputmode="numeric"></label>' +
      '<label>Enfants<input type="number" name="en" min="0" step="1" value="0" inputmode="numeric"></label>' +
      '<button type="submit" class="btn btn-primary">Ajouter</button>' +
      '<p class="status" role="status" aria-live="polite" data-form-msg></p></form>' +
      (rep.people.length ? '<h4>Personnes ajoutées</h4><ul class="list-plain">' + rep.people.map(function (g) {
        return '<li class="add-item"><span>' + esc(g.nom) + ' : ' + g.ad + ' adulte' + (g.ad > 1 ? 's' : '') + ', ' + g.en + ' enfant' + (g.en > 1 ? 's' : '') + '</span><button type="button" class="btn btn-secondary" data-people-del="' + esc(g.id) + '" aria-label="Supprimer ' + esc(g.nom) + '">Supprimer</button></li>';
      }).join('') + '</ul>' : '') + '</details>';
  }
  function renderPeople(force) {
    var box = $('#rep-people'), open = box.querySelector('details') && box.querySelector('details').open;
    if (!force && box.contains(document.activeElement)) { return; }
    box.innerHTML = peopleHTML();
    if (open) { box.querySelector('details').open = true; }
  }

  function bindAdds() {
    $$('.js-extras').forEach(function (el) { el.innerHTML = extrasFormHTML(); });
    updateExtrasList();
    document.addEventListener('submit', function (e) {
      var f = e.target, msg = f.querySelector('[data-form-msg]');
      if (f.hasAttribute('data-extra-form')) {
        e.preventDefault();
        var label = f.elements.label.value.trim(), qty = Number(f.elements.qty.value);
        if (!label) { msg.textContent = 'Indiquez le nom du produit.'; f.elements.label.focus(); return; }
        if (!(qty > 0)) { msg.textContent = 'Indiquez une quantité supérieure à 0.'; f.elements.qty.focus(); return; }
        var fam = f.elements.fam.value, xid = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
        rep.extras.push({ id: xid, label: label, qty: qty, unit: f.elements.unit.value, rayon: f.elements.rayon.value, price: Number(f.elements.price.value) || 0 });
        if (fam && repFams().some(function (z) { return z.id === fam; })) { rep.a['extra:' + xid] = {}; rep.a['extra:' + xid][fam] = qty; }
        else { fam = ''; }
        repSave(); updateExtrasList(); allUpdate();
        $$('[data-extra-form]').forEach(function (x) { x.reset(); var m = x.querySelector('[data-form-msg]'); m.textContent = ''; });
        f.querySelector('[data-form-msg]').textContent = label + ' ajouté' + (fam ? ' et attribué à ' + famName(fam) + '.' : '. Dans la répartition, il est dans « Non attribué ».');
        f.elements.label.focus();
      } else if (f.hasAttribute('data-people-form')) {
        e.preventDefault();
        var nom = f.elements.nom.value.trim(), ad = Math.max(0, Math.floor(Number(f.elements.ad.value) || 0)), en = Math.max(0, Math.floor(Number(f.elements.en.value) || 0));
        if (!nom) { msg.textContent = 'Indiquez un nom.'; f.elements.nom.focus(); return; }
        if (ad + en < 1) { msg.textContent = 'Indiquez au moins une personne.'; f.elements.ad.focus(); return; }
        rep.people.push({ id: 'x-' + Date.now().toString(36), nom: nom, ad: ad, en: en });
        repSave(); allUpdate(); renderPeople(true);
        $('#rep-people details').open = true;
        $('#rep-people [data-form-msg]').textContent = nom + ' ajouté. Cliquez sur « Tout recalculer » pour rééquilibrer.';
        $('#rep-people [name="nom"]').focus();
      }
    });
    document.addEventListener('click', function (e) {
      var x = e.target.closest('[data-extra-del]'), g = e.target.closest('[data-people-del]');
      if (x) {
        var id = x.getAttribute('data-extra-del');
        rep.extras = rep.extras.filter(function (z) { return z.id !== id; }); delete rep.a['extra:' + id];
        repSave(); updateExtrasList(); allUpdate(); repSay('Produit supprimé.');
      } else if (g) {
        var gid = g.getAttribute('data-people-del');
        rep.people = rep.people.filter(function (z) { return z.id !== gid; });
        repSave(); allUpdate(); renderPeople(true); $('#rep-people details').open = true; repSay('Personne supprimée de la répartition.');
      }
    });
    document.addEventListener('change', function (e) {
      var c = e.target.closest && e.target.closest('[data-inc]');
      if (!c) { return; }
      rep.inc[c.getAttribute('data-inc')] = c.checked;
      repSave(); allUpdate(); renderPeople(true); $('#rep-people details').open = true;
      repSay(c.checked ? 'Famille ajoutée à la répartition. Cliquez sur « Tout recalculer » pour rééquilibrer.' : 'Famille retirée, ses lignes sont dans « Non attribué ».');
      var again = $('#rep-people [data-inc="' + c.getAttribute('data-inc') + '"]'); if (again) { again.focus(); }
    });
    $('#rep-print').addEventListener('click', function () { printRepart(null); });
    $('#repart').addEventListener('click', function (e) {
      var b = e.target.closest('[data-print]');
      if (b) { printRepart(b.getAttribute('data-print')); }
    });
    window.addEventListener('afterprint', function () { $('#print-area').innerHTML = ''; });
  }

  /* Export mis en page (impression ou PDF) */

  function printRepart(famId) {
    var fams = famId ? repCtx.fams.filter(function (f) { return f.id === famId; }) : repCtx.fams, items = repCtx.items;
    var date = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    var foot = '<p class="pp-foot">Quantités estimées, arrondies à l’unité d’achat. Liste établie le ' + esc(date) + '.</p>';
    var byRayon = function (rows) {
      return RAYONS.map(function (r) {
        var rr = rows.filter(function (x) { return x.it.rayon === r; });
        return rr.length ? '<h2>' + esc(r) + '</h2><table><thead><tr><th scope="col" class="pp-box"><span class="sr-only">Fait</span></th><th scope="col">Produit</th><th scope="col" class="num">Quantité</th></tr></thead><tbody>' +
          rr.map(function (x) { return '<tr><td class="pp-box">☐</td><th scope="row">' + esc(x.it.label) + '</th><td class="num">' + esc(qtxt(x.it, x.q)) + '</td></tr>'; }).join('') + '</tbody></table>' : '';
      }).join('');
    };
    var html = '';
    if (!famId) {
      html += '<section class="pp-page"><header class="pp-head"><p class="pp-kicker">Repas de Noël</p><h1>Qui apporte quoi</h1></header>' +
        RAYONS.map(function (r) {
          var rr = items.filter(function (it) { return it.rayon === r && (!it.free || assignedOf(it, fams) > 0); });
          return rr.length ? '<h2>' + esc(r) + '</h2><table><thead><tr><th scope="col">Produit</th><th scope="col" class="num">Total</th><th scope="col">Qui l’apporte</th></tr></thead><tbody>' +
            rr.map(function (it) {
              var who = fams.filter(function (f) { return ((rep.a[it.key] || {})[f.id] || 0) > 0; }).map(function (f) { return esc(f.nom) + ' : ' + esc(qtxt(it, rep.a[it.key][f.id])); });
              var d = rnd(it.need - assignedOf(it, fams), it.step);
              if (d > 0 && !it.free) { who.push('À attribuer : ' + esc(qtxt(it, d))); }
              return '<tr><th scope="row">' + esc(it.label) + '</th><td class="num">' + esc(qtxt(it, it.need)) + '</td><td>' + who.join('<br>') + '</td></tr>';
            }).join('') + '</tbody></table>' : '';
        }).join('') + foot + '</section>';
    }
    fams.forEach(function (f) {
      var rows = [];
      items.forEach(function (it) { var q = (rep.a[it.key] || {})[f.id]; if (q > 0) { rows.push({ it: it, q: q }); } });
      html += '<section class="pp-page"><header class="pp-head"><p class="pp-kicker">Repas de Noël</p><h1>Vos courses</h1><p class="pp-fam">' + esc(f.nom) + '</p></header>' +
        (rows.length ? byRayon(rows) : '<p>Rien à acheter pour cette famille.</p>') + foot + '</section>';
    });
    $('#print-area').innerHTML = html;
    window.print();
  }

  /* Onglet Comptes : dépenses saisies par les familles, partage au prorata du nombre de personnes */

  var CKEY = 'noel-comptes-v1';
  var cpt = { pers: {}, excl: {} };
  try { cpt = Object.assign(cpt, JSON.parse(localStorage.getItem(CKEY)) || {}); } catch (e) { /* ignore */ }
  function cptSave() { try { localStorage.setItem(CKEY, JSON.stringify(cpt)); } catch (e) { /* ignore */ } }
  function eur2(c) { return (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'; }
  function comptesData() {
    var cou = state.cou || { done: [], prix: {} };
    var paid = {}, items = {}, noPrice = 0;
    cou.done.forEach(function (k) {
      var fam = k.split('|')[0], p = cou.prix[k];
      if (p == null) { noPrice++; return; }
      var c = Math.round(Number(p) * 100);
      paid[fam] = (paid[fam] || 0) + c;
      (items[fam] = items[fam] || []).push({ prod: k.split('|')[2], c: c });
    });
    var rows = state.guests.familles.map(function (f) {
      var n = cpt.pers[f.id] != null ? cpt.pers[f.id] : famStats(f).n;
      var inc = cpt.excl[f.id] == null ? (n > 0 || !!paid[f.id]) : !cpt.excl[f.id];
      return { id: f.id, nom: f.nom, n: n, inc: inc, paid: paid[f.id] || 0, items: items[f.id] || [] };
    });
    var total = rows.reduce(function (a, r) { return a + r.paid; }, 0);
    var N = rows.reduce(function (a, r) { return a + (r.inc ? r.n : 0); }, 0);
    var left = total;
    var inc = rows.filter(function (r) { return r.inc && r.n > 0; });
    inc.forEach(function (r, i) {
      r.share = i === inc.length - 1 ? left : Math.round(total * r.n / N);
      left -= r.share;
    });
    rows.forEach(function (r) { if (r.share == null) { r.share = 0; } r.bal = r.paid - r.share; });
    var cr = rows.filter(function (r) { return r.bal > 0; }).map(function (r) { return { nom: r.nom, v: r.bal }; });
    var de = rows.filter(function (r) { return r.bal < 0; }).map(function (r) { return { nom: r.nom, v: -r.bal }; });
    var tr = [], i = 0, j = 0;
    while (i < de.length && j < cr.length) {
      var m = Math.min(de[i].v, cr[j].v);
      if (m > 0) { tr.push({ from: de[i].nom, to: cr[j].nom, v: m }); }
      de[i].v -= m; cr[j].v -= m;
      if (de[i].v === 0) { i++; }
      if (cr[j].v === 0) { j++; }
    }
    return { rows: rows, total: total, N: N, tr: tr, noPrice: noPrice };
  }
  function renderComptes() {
    if (!state.guests) { return; }
    var box = $('#comptes');
    if (box.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') { return; }
    var d = comptesData(), perP = d.N ? d.total / d.N : 0;
    var html = '<div class="summary cpt-sum"><div class="stat"><span class="stat-n">' + eur2(d.total) + '</span><span class="stat-l">Total dépensé</span></div>' +
      '<div class="stat"><span class="stat-n">' + d.N + '</span><span class="stat-l">Personnes qui partagent</span></div>' +
      '<div class="stat"><span class="stat-n">' + eur2(perP) + '</span><span class="stat-l">Par personne</span></div></div>' +
      (d.noPrice ? '<p class="notice">' + d.noPrice + ' produit' + (d.noPrice > 1 ? 's cochés n’ont' : ' coché n’a') + ' pas de prix saisi. ' + (d.noPrice > 1 ? 'Ils ne sont pas comptés.' : 'Il n’est pas compté.') + '</p>' : '') +
      '<div class="table-wrap" tabindex="0" role="region" aria-label="Comptes par famille"><table><thead><tr><th scope="col">Famille</th><th scope="col" class="num">Personnes</th><th scope="col">Partage</th><th scope="col" class="num">A payé</th><th scope="col" class="num">Sa part</th><th scope="col" class="num">Solde</th></tr></thead><tbody>' +
      d.rows.map(function (r) {
        return '<tr><th scope="row">' + esc(r.nom) + '</th><td class="num"><input type="number" min="0" step="1" inputmode="numeric" class="cpt-n" data-cpt-n="' + esc(r.id) + '" value="' + r.n + '" aria-label="Nombre de personnes, ' + esc(r.nom) + '"></td>' +
          '<td><label class="choice"><input type="checkbox" data-cpt-inc="' + esc(r.id) + '"' + (r.inc ? ' checked' : '') + '><span>Inclus</span></label></td>' +
          '<td class="num">' + eur2(r.paid) + '</td><td class="num">' + eur2(r.share) + '</td>' +
          '<td class="num"><strong class="' + (r.bal > 0 ? 'cpt-pos' : r.bal < 0 ? 'cpt-neg' : '') + '">' + (r.bal > 0 ? '+' : '') + eur2(r.bal) + '</strong></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<h3>Qui doit combien à qui</h3>' +
      (d.tr.length ? '<ul class="list-plain">' + d.tr.map(function (t) { return '<li><strong>' + esc(t.from) + '</strong> doit ' + eur2(t.v) + ' à <strong>' + esc(t.to) + '</strong></li>'; }).join('') + '</ul>' : '<p class="muted">Rien à régler pour le moment.</p>') +
      '<h3>Détail des dépenses</h3>' +
      (d.rows.filter(function (r) { return r.items.length; }).map(function (r) {
        return '<details class="add-box"><summary>' + esc(r.nom) + ' : ' + eur2(r.paid) + '</summary><ul class="list-plain">' + r.items.map(function (x) { return '<li>' + esc(x.prod) + ' : ' + eur2(x.c) + '</li>'; }).join('') + '</ul></details>';
      }).join('') || '<p class="muted">Aucun prix saisi pour le moment.</p>');
    var open = $$('#comptes details').map(function (x) { return x.open; });
    box.innerHTML = html;
    $$('#comptes details').forEach(function (x, i) { x.open = !!open[i]; });
    box._data = d;
  }
  function copyComptes() {
    var d = comptesData(), out = ['Comptes du repas de Noël (' + today() + ')', 'Total dépensé : ' + eur2(d.total) + ' pour ' + d.N + ' personnes (' + eur2(d.N ? d.total / d.N : 0) + ' par personne)', ''];
    d.rows.forEach(function (r) { if (r.inc || r.paid) { out.push(r.nom + ' : a payé ' + eur2(r.paid) + ', sa part ' + eur2(r.share) + ', solde ' + eur2(r.bal)); } });
    out.push('', 'Remboursements :');
    if (d.tr.length) { d.tr.forEach(function (t) { out.push('- ' + t.from + ' doit ' + eur2(t.v) + ' à ' + t.to); }); } else { out.push('- rien à régler'); }
    var text = out.join('\n');
    var ok = function () { csay('Comptes copiés.', 'ok'); }, ko = function () { csay('Erreur : copie impossible.', 'error'); };
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(ok, ko); } else { ko(); }
  }
  function csay(t, kind) { var el = $('#cpt-status'); el.textContent = t; el.className = 'status' + (kind ? ' ' + kind : ''); }
  function bindComptes() {
    $('#cpt-copy').addEventListener('click', copyComptes);
    $('#comptes').addEventListener('change', function (e) {
      var n = e.target.closest('[data-cpt-n]'), c = e.target.closest('[data-cpt-inc]');
      if (n) { cpt.pers[n.dataset.cptN] = Math.max(0, parseInt(n.value, 10) || 0); }
      if (c) { cpt.excl[c.dataset.cptInc] = c.checked ? 0 : 1; }
      if (n || c) { cptSave(); document.activeElement.blur(); renderComptes(); }
    });
  }

  /* Rafraîchissement */

  function render() { renderFamilies(); renderCourses(); repRefresh(); renderComptes(); }

  function fetchCou() {
    if (!API_URL) { return Promise.resolve(state.cou); }
    return fetch(API_URL + '?action=courses', { redirect: 'follow', cache: 'no-store' }).then(function (r) { return r.json(); })
      .then(function (j) { return j.ok ? { done: j.done || [], prix: j.prix || {} } : state.cou; }).catch(function () { return state.cou; });
  }
  function refresh() {
    return Promise.all([apiGet(), fetchCou()]).then(function (res) {
      var data = res[0]; state.cou = res[1] || { done: [], prix: {} };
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
    ['reponses', 'courses', 'repartition', 'comptes'].forEach(function (k) {
      var on = k === id, t = $('#tab-' + k);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      $('#panel-' + k).hidden = !on;
      if (on && focus) { t.focus(); }
    });
  }

  function bind() {
    var tabs = ['reponses', 'courses', 'repartition', 'comptes'];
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
    bindRepart();
    bindAdds();
    bindComptes();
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
