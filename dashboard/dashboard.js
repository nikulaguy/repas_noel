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
    var t = String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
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
    return String(s || '').split(/[,;\/\n+]| et | ou /i).map(function (x) { return x.trim(); }).filter(function (x) {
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
