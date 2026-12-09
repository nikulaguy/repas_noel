(function () {
  'use strict';

  var API_URL = (window.CONFIG && window.CONFIG.API_URL) || '';
  var DEMO_KEY = 'noel-demo-v1';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }

  var state = { menu: null, guests: null, remote: { people: [], familles: [] }, famId: null, added: {}, wiz: null };

  /* Accès aux données */

  function getJSON(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) { if (!r.ok) { throw new Error(url); } return r.json(); });
  }

  function demoLoad() {
    try { return JSON.parse(localStorage.getItem(DEMO_KEY)) || { people: [], familles: [] }; }
    catch (e) { return { people: [], familles: [] }; }
  }

  function toRow(p, fid, fnom) {
    return {
      id: p.id, familleId: fid, famille: fnom, prenom: p.prenom, type: p.type,
      moinsDe10: p.moinsDe10 ? 'oui' : 'non', presence: p.presence, raclette: p.raclette,
      typeRaclette: p.typeRaclette, accessoires: p.accessoires, aperoAutre: p.aperoAutre || '', huitres: p.huitres, foieGras: p.foieGras,
      saumon: p.saumon, apero: p.apero, vin: p.vin, dessert: p.dessert, dessertAutre: p.dessertAutre,
      ajoute: p.ajoute ? 'oui' : 'non', maj: new Date().toISOString()
    };
  }

  function apiGet() {
    if (!API_URL) { return Promise.resolve(demoLoad()); }
    return fetch(API_URL + '?action=all', { redirect: 'follow' })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.ok) { throw new Error(j.error || 'api'); } return j; });
  }

  function apiSave(payload) {
    if (!API_URL) {
      var d = demoLoad();
      payload.people.forEach(function (p) {
        var row = toRow(p, payload.familleId, payload.famille);
        var i = d.people.findIndex(function (x) { return x.id === p.id; });
        if (i >= 0) { d.people[i] = row; } else { d.people.push(row); }
      });
      if (payload.appareil) {
        var f = { familleId: payload.familleId, famille: payload.famille, appareil: payload.appareil.oui, qui: payload.appareil.qui, maj: new Date().toISOString() };
        var k = d.familles.findIndex(function (x) { return x.familleId === payload.familleId; });
        if (k >= 0) { d.familles[k] = f; } else { d.familles.push(f); }
      }
      localStorage.setItem(DEMO_KEY, JSON.stringify(d));
      return Promise.resolve({ ok: true });
    }
    return fetch(API_URL, {
      method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    }).then(function (r) { return r.json(); })
      .then(function (j) { if (!j.ok) { throw new Error(j.error || 'api'); } return j; });
  }

  function apiReset(id, fid) {
    if (!API_URL) {
      var d = demoLoad();
      d.people = d.people.filter(function (x) { return x.id !== id; });
      localStorage.setItem(DEMO_KEY, JSON.stringify(d));
      return Promise.resolve({ ok: true });
    }
    return fetch(API_URL, {
      method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'reset', familleId: fid, id: id })
    }).then(function (r) { return r.json(); })
      .then(function (j) { if (!j.ok) { throw new Error(j.error || 'api'); } return j; });
  }

  /* Modèle */

  function famById(id) { return state.guests.familles.filter(function (f) { return f.id === id; })[0]; }
  function rowOf(id) { return state.remote.people.filter(function (r) { return r.id === id; })[0] || null; }
  function famRow(id) { return state.remote.familles.filter(function (r) { return r.familleId === id; })[0] || null; }

  function familyPeople(f) {
    var known = f.personnes.map(function (p) { return Object.assign({ ajoute: false }, p); });
    var extra = state.remote.people.filter(function (r) {
      return r.familleId === f.id && r.ajoute === 'oui' && !known.some(function (k) { return k.id === r.id; });
    }).map(function (r) {
      return { id: r.id, prenom: r.prenom, type: r.type, moinsDe10: r.moinsDe10 === 'oui', presenceAConfirmer: false, ajoute: true };
    });
    var all = known.concat(extra);
    (state.added[f.id] || []).forEach(function (a) { if (!all.some(function (k) { return k.id === a.id; })) { all.push(a); } });
    return all;
  }

  var PRESENCE_LABEL = { '': 'À renseigner', oui: 'Présent', non: 'Absent', incertain: 'Pas encore sûr' };
  var LABEL = { presence: 'Présence', raclette: 'Raclette', types: 'Types', acc: 'Accessoires', huitres: 'Huîtres', foie: 'Foie gras',
    saumon: 'Saumon', apero: 'Apéro', vin: 'Vin', vintypes: 'Types de vin', dessert: 'Dessert', recap: 'Récapitulatif' };
  var RADIO = ['presence', 'raclette', 'huitres', 'foie', 'saumon', 'vin'];
  var ANS_KEY = 'noel-ans-v1-';

  function titleOf(k, p) {
    return ({ presence: 'Présence de ' + p.prenom, raclette: 'Raclette : quelle portion ?', types: 'Raclette : quels types ?',
      acc: 'Raclette : quels accessoires ?', huitres: 'Huîtres : combien ?', foie: 'Foie gras : en voulez-vous ?',
      saumon: 'Saumon : en voulez-vous ?', apero: 'Apéro : quelles boissons ?', vin: 'Vin au repas : en voulez-vous ?', vintypes: 'Vin : quels types ?', dessert: 'Dessert : quels choix ?',
      recap: 'Récapitulatif de ' + p.prenom })[k];
  }

  /* Vues */

  var heroHTML = '';
  function show(view) {
    $('#hero-sub').innerHTML = view === 'people' ? 'Choisissez un prénom et répondez à toutes les questions.' : heroHTML;
    $('#hero-back').hidden = view !== 'people';
    $('#families-section').hidden = view !== 'family';
    $('#family-section').hidden = view !== 'people';
    $('#wizard-section').hidden = view !== 'wizard';
    document.body.classList.toggle('in-wizard', view === 'wizard');
    document.body.classList.toggle('is-home', view === 'family');
    (view === 'wizard' ? $('#logo-slot') : document.querySelector('.logo-bar')).appendChild($('#logo'));
    var h = view === 'family' ? $('#families-title') : view === 'people' ? $('#family-title') : $('#wizard-title');
    h.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    animIn($('#' + (view === 'family' ? 'families' : view === 'people' ? 'family' : 'wizard') + '-section'), 'view-in');
    animIn($('#hero-sub'), 'view-in');
  }

  function animIn(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function leaveOk() {
    return !(state.wiz && state.wiz.dirty) || window.confirm('Des réponses ne sont pas enregistrées. Quitter quand même ?');
  }

  /* Rendu : familles */

  function renderFamilies() {
    var ul = $('#families');
    ul.innerHTML = state.guests.familles.map(function (f) {
      var people = familyPeople(f);
      var done = people.filter(function (p) { return rowOf(p.id); }).length;
      var cls = done > 0 ? 'family-status done' : 'family-status';
      var txt = done > 0 ? done + ' sur ' + people.length + ' renseignés' : 'Aucune réponse enregistrée';
      return '<li><button type="button" class="family-card" data-family="' + esc(f.id) + '">' +
        '<span class="family-name">' + esc(f.nom) + '</span>' +
        '<span class="' + cls + '">' + esc(txt) + '</span></button></li>';
    }).join('');
    ul.setAttribute('aria-busy', 'false');
  }

  /* Rendu : choix du nom */

  function personCard(p) {
    var r = rowOf(p.id);
    var meta = [p.type === 'enfant' ? 'Enfant' : 'Adulte'];
    if (p.moinsDe10) { meta.push('Moins de 10 ans'); }
    var full = r && missingKeys(newWiz(p)).length === 0;
    var trash = r ? '<button type="button" class="icon-btn reset-btn" data-reset="' + esc(p.id) + '" aria-label="Supprimer les infos de ' + esc(p.prenom) + '"><svg aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg></button>' : '';
    return '<li><button type="button" class="family-card person-card' + (r ? ' has-reset' : '') + '" data-pick="' + esc(p.id) + '">' +
      '<span class="family-name">' + esc(p.prenom) + '</span>' +
      '<span class="person-meta">' + esc(meta.join(' · ')) + '</span>' +
      '<span class="family-status">' + (r ? 'Enregistré : <span class="' + (full ? 'st-ok' : 'st-ko') + '">' + (full ? 'complet' : 'incomplet') + '</span>' : 'À renseigner') + '</span></button>' + trash + '</li>';
  }

  function renderPeople() {
    var f = famById(state.famId);
    var people = familyPeople(f);
    var group = function (t, label) {
      var list = people.filter(function (p) { return p.type === t; });
      return list.length ? '<h3>' + label + ' (' + list.length + ')</h3><ul class="family-list people-list">' + list.map(personCard).join('') + '</ul>' : '';
    };
    $('#family-title').textContent = 'Qui êtes-vous ?';
    var fr = famRow(state.famId) || { appareil: '', qui: '' };
    var appareil = '<fieldset class="group appareil" id="appareil-group"><legend class="group-title">Appareil à raclette</legend>' +
      '<p class="help">Une personne de la famille peut-elle en apporter un ? Ce choix s’enregistre automatiquement.</p>' +
      '<div class="choice-row">' + radio('appareil', 'oui', 'Oui', fr.appareil === 'oui') + radio('appareil', 'non', 'Non', fr.appareil === 'non') + '</div>' +
      '<div class="field" id="qui-wrap"' + (fr.appareil === 'oui' ? '' : ' hidden') + '><label for="qui">Qui l’apporte ?</label>' +
      '<input type="text" id="qui" maxlength="80" autocomplete="off" value="' + esc(fr.qui) + '"></div>' +
      '<p class="status" id="appareil-status" role="status" aria-live="polite"></p></fieldset>';
    $('#people').innerHTML = appareil + group('adulte', 'Adultes') + group('enfant', 'Enfants') +
      '<fieldset class="add-guest"><legend class="group-title">Un invité manque ?</legend><div class="add-row">' +
      '<div class="field"><label for="add-prenom">Prénom</label><input type="text" id="add-prenom" maxlength="60" autocomplete="off"></div>' +
      '<fieldset class="group"><legend class="help">Type</legend><div class="choice-row">' +
      radio('add-type', 'adulte', 'Adulte', true) + radio('add-type', 'enfant', 'Enfant', false) + '</div></fieldset>' +
      '<button type="button" class="btn btn-secondary" id="add-btn">Ajoutez cet invité</button></div>' +
      '<p class="status" id="add-msg" role="status"></p></fieldset>';
  }

  function slug(s) {
    return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  function addGuest() {
    var input = $('#add-prenom'), msg = $('#add-msg');
    var prenom = input.value.trim();
    if (!prenom) { say(msg, 'Erreur : saisissez un prénom.', 'error'); input.focus(); return; }
    var type = ($('input[name="add-type"]:checked') || {}).value || 'adulte';
    var fid = state.famId;
    var p = { id: fid + '-ajout-' + slug(prenom) + '-' + Math.random().toString(36).slice(2, 6), prenom: prenom, type: type, moinsDe10: false, presenceAConfirmer: false, ajoute: true };
    (state.added[fid] = state.added[fid] || []).push(p);
    openPerson(p.id);
  }

  /* Modèle du questionnaire */

  function loadAns(id) {
    try { var s = JSON.parse(localStorage.getItem(ANS_KEY + id)); return Array.isArray(s) ? s : null; } catch (e) { return null; }
  }
  function persistAns(w) {
    try { localStorage.setItem(ANS_KEY + w.p.id, JSON.stringify(Object.keys(w.ans))); } catch (e) { /* ignoré */ }
  }

  function newWiz(p) {
    var r = rowOf(p.id), a;
    if (r) {
      a = { kid: p.type === 'enfant', presence: r.presence || '', raclette: r.raclette || 'aucune', types: (r.typeRaclette || []).slice(), acc: (r.accessoires || []).slice(),
        huitres: String(Number(r.huitres) || 0), foie: Number(r.foieGras) > 0 ? 'oui' : 'non', saumon: r.saumon || 'non',
        apero: (r.apero || []).slice(), vin: r.vin == null ? '' : (r.vin.length ? 'oui' : 'non'), vinTypes: (r.vin || []).filter(function (t) { return t !== 'Oui'; }), dessert: (r.dessert || []).slice(), autre: r.dessertAutre || '', aperoAutre: r.aperoAutre || '' };
    } else {
      a = { kid: p.type === 'enfant', presence: p.presenceAConfirmer ? 'incertain' : '', raclette: '', types: [], acc: [], huitres: '', foie: '', saumon: '',
        apero: [], vin: '', vinTypes: [], dessert: [], autre: '', aperoAutre: '' };
    }
    var ans = {};
    if (r) {
      var stored = loadAns(p.id);
      ['presence', 'raclette', 'types', 'acc', 'huitres', 'foie', 'saumon', 'apero', 'vin', 'dessert'].forEach(function (k) {
        if (!stored || stored.indexOf(k) >= 0) { ans[k] = true; } else if (RADIO.indexOf(k) >= 0 && k !== 'presence') { a[k] = ''; }
      });
    }
    if (a.presence) { ans.presence = true; }
    return { p: p, a: a, ans: ans, step: 'presence', dirty: false };
  }

  function stepsOf(a) {
    if (a.presence === '') { return ['presence']; }
    if (a.presence === 'non') { return ['presence', 'recap']; }
    var s = ['presence', 'raclette'];
    if (a.raclette && a.raclette !== 'aucune') { s.push('types', 'acc'); }
    s = s.concat(['huitres', 'foie', 'saumon', 'apero']);
    if (!a.kid) { s.push('vin'); if (a.vin === 'oui') { s.push('vintypes'); } }
    return s.concat(['dessert', 'recap']);
  }
  function isAnswered(w, k) {
    if (k === 'recap') { return true; }
    if (k === 'vintypes') { return w.a.vinTypes.length > 0; }
    return RADIO.indexOf(k) >= 0 ? w.a[k] !== '' : !!w.ans[k];
  }
  function missingKeys(w) {
    return stepsOf(w.a).filter(function (k) { return !isAnswered(w, k); });
  }

  function collect(w) {
    var a = w.a, p = w.p, off = a.presence === 'non';
    var vinOut = (off || a.kid || a.vin === 'non') ? [] : (a.vin === 'oui' ? (a.vinTypes.length ? a.vinTypes.slice() : ['Oui']) : null);
    var rac = off ? 'aucune' : (a.raclette || 'aucune');
    var noRac = off || rac === 'aucune';
    return {
      id: p.id, prenom: p.prenom, type: p.type, moinsDe10: !!p.moinsDe10, ajoute: !!p.ajoute, presence: a.presence,
      raclette: rac, typeRaclette: noRac ? [] : a.types, accessoires: noRac ? [] : a.acc,
      huitres: off ? 0 : (Number(a.huitres) || 0),
      foieGras: off ? 0 : (a.foie === 'oui' ? 1 : 0),
      saumon: off ? 'non' : (a.saumon || 'non'),
      apero: off ? [] : (a.kid ? a.apero.filter(function (t) { return state.menu.apero.softs.indexOf(t) >= 0; }) : a.apero), vin: vinOut, aperoAutre: off ? '' : (a.aperoAutre || '').trim(), dessert: off ? [] : a.dessert, dessertAutre: off ? '' : (a.autre || '').trim()
    };
  }

  function summaryOf(w, k) {
    var a = w.a, m = state.menu;
    var list = function (v) { return v.length ? v.join(', ') : 'Aucun'; };
    var label = function (arr, v) { var o = arr.filter(function (x) { return String(x.value) === String(v); })[0]; return o ? o.label : v; };
    switch (k) {
      case 'presence': return PRESENCE_LABEL[a.presence];
      case 'raclette': return label(m.raclette.portions, a.raclette);
      case 'types': return list(a.types);
      case 'acc': return list(a.acc);
      case 'huitres': return label(m.huitres, a.huitres);
      case 'foie': return a.foie === 'oui' ? 'Oui' : 'Non';
      case 'saumon': return a.saumon === 'oui' ? 'Oui' : 'Non';
      case 'apero': return list(a.apero.concat(a.aperoAutre ? [a.aperoAutre] : []));
      case 'vin': return a.vin === 'oui' ? 'Oui' : 'Non';
      case 'vintypes': return list(a.vinTypes);
      case 'dessert': return list(a.dessert.concat(a.autre ? [a.autre] : []));
    }
    return '';
  }

  /* Rendu : questionnaire */

  function radio(name, val, label, checked, key) {
    return '<label class="choice"><input type="radio" name="' + esc(name) + '" value="' + esc(val) + '"' + (key ? ' data-k="' + key + '"' : '') + (checked ? ' checked' : '') + '><span>' + esc(label) + '</span></label>';
  }
  function check(name, val, label, checked, key) {
    return '<label class="choice"><input type="checkbox" name="' + esc(name) + '" value="' + esc(val) + '"' + (key ? ' data-k="' + key + '"' : '') + (checked ? ' checked' : '') + '><span>' + esc(label) + '</span></label>';
  }

  function panelHTML(w, k) {
    var a = w.a, m = state.menu, p = w.p, h = '';
    var multi = function (key, arr) { return '<div class="choice-row">' + arr.map(function (t) { return check('q-' + key, t, t, a[key].indexOf(t) >= 0, key); }).join('') + '</div>'; };
    switch (k) {
      case 'presence':
        h = '<div class="choice-row">' + radio('q-presence', 'oui', 'Présent', a.presence === 'oui', 'presence') +
          radio('q-presence', 'non', 'Absent', a.presence === 'non', 'presence') +
          radio('q-presence', 'incertain', 'Pas encore sûr', a.presence === 'incertain', 'presence') + '</div>';
        if (a.presence === '') { h += '<p class="help">Répondez à cette question pour afficher la suite.</p>'; }
        break;
      case 'raclette':
        h = '<div class="choice-row">' + m.raclette.portions.map(function (o) { return radio('q-raclette', o.value, o.label, a.raclette === o.value, 'raclette'); }).join('') + '</div>';
        break;
      case 'types': h = '<p class="help">Plusieurs choix possibles.</p>' + multi('types', m.raclette.types); break;
      case 'acc': h = '<p class="help">Plusieurs choix possibles, sans quantité.</p>' + multi('acc', m.raclette.accessoires); break;
      case 'huitres':
        h = '<div class="choice-row">' + m.huitres.map(function (o) { return radio('q-huitres', o.value, o.label, a.huitres === String(o.value), 'huitres'); }).join('') + '</div>';
        break;
      case 'foie':
        h = '<div class="choice-row">' + radio('q-foie', 'oui', 'Oui', a.foie === 'oui', 'foie') + radio('q-foie', 'non', 'Non', a.foie === 'non', 'foie') + '</div>';
        break;
      case 'saumon':
        h = '<div class="choice-row">' + radio('q-saumon', 'oui', 'Oui', a.saumon === 'oui', 'saumon') + radio('q-saumon', 'non', 'Non', a.saumon === 'non', 'saumon') + '</div>';
        break;
      case 'apero':
        h = '<p class="help">Plusieurs choix possibles, sans quantité.</p>' + (a.kid ? multi('apero', m.apero.softs) :
          multi('apero', m.apero.boissons) + '<fieldset class="subgroup"><legend>Softs</legend>' + multi('apero', m.apero.softs) + '</fieldset>') +
          '<div class="field"><label for="q-apero-autre">Autre boisson, précisez</label><input type="text" id="q-apero-autre" data-k="aperoAutre" maxlength="120" autocomplete="off" value="' + esc(a.aperoAutre) + '"></div>';
        break;
      case 'vin':
        h = '<div class="choice-row">' + radio('q-vin', 'oui', 'Oui', a.vin === 'oui', 'vin') + radio('q-vin', 'non', 'Non', a.vin === 'non', 'vin') + '</div>';
        break;
      case 'vintypes':
        h = '<p class="help">Plusieurs choix possibles, sans quantité.</p>' + multi('vinTypes', m.vin);
        break;
      case 'dessert':
        h = '<p class="help">Plusieurs choix possibles.</p>' + multi('dessert', m.dessert) +
          '<div class="field"><label for="q-autre">Autre dessert, précisez</label><input type="text" id="q-autre" data-k="autre" maxlength="120" autocomplete="off" value="' + esc(a.autre) + '"></div>';
        break;
      case 'recap':
        h = '<ul class="recap">' + stepsOf(a).filter(function (x) { return x !== 'recap'; }).map(function (x) {
          var ok = isAnswered(w, x);
          return '<li><span><strong>' + esc(LABEL[x]) + ' :</strong> ' + (ok ? esc(summaryOf(w, x)) : '<span class="todo">À renseigner</span>') + '</span>' +
            '<button type="button" class="icon-btn" data-go="' + x + '" aria-label="' + (ok ? 'Modifier' : 'Répondre') + ' : ' + esc(LABEL[x]) + '"><svg aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button></li>';
        }).join('') + '</ul>';
        break;
    }
    return h;
  }

  function renderNav() {
    var w = state.wiz, steps = stepsOf(w.a), idx = steps.indexOf(w.step);
    var last = idx >= steps.length - 1;
    $$('[data-prev]').forEach(function (b) { b.disabled = idx <= 0; });
    $$('#mini-header [data-next]').forEach(function (b) { b.disabled = last; });
    $$('#action-bar [data-next]').forEach(function (b) { b.hidden = last; });
    var sv = $('#action-bar [data-save]');
    sv.className = 'btn ' + (w.step === 'recap' ? 'btn-primary' : 'btn-secondary');
    $('#action-bar .action-inner').classList.toggle('is-recap', w.step === 'recap');
    $('#back-person').parentElement.hidden = w.step === 'recap';
  }

  function renderPanel() {
    var w = state.wiz;
    $('#wiz-panel').innerHTML = '<div role="group" aria-labelledby="q-title"><h3 id="q-title" tabindex="-1">' + esc(titleOf(w.step, w.p)) + '</h3>' + panelHTML(w, w.step) + '</div>';
  }

  function goStep(k, focus) {
    var w = state.wiz;
    if (stepsOf(w.a).indexOf(k) < 0) { k = 'presence'; }
    w.step = k;
    renderNav(); renderPanel();
    animIn($('#wiz-panel').firstElementChild, 'step-in');
    if (focus !== false) { $('#q-title').focus({ preventScroll: true }); window.scrollTo(0, 0); }
  }

  function step(delta) {
    var w = state.wiz, steps = stepsOf(w.a), i = steps.indexOf(w.step);
    if (delta > 0 && ['types', 'acc', 'apero', 'dessert'].indexOf(w.step) >= 0 && !w.ans[w.step]) { w.ans[w.step] = true; persistAns(w); }
    goStep(steps[Math.max(0, Math.min(steps.length - 1, i + delta))]);
  }

  function openPerson(id) {
    var f = famById(state.famId);
    var p = familyPeople(f).filter(function (x) { return x.id === id; })[0];
    if (!p) { return; }
    state.wiz = newWiz(p);
    $('#wizard-title').textContent = p.prenom;
    $('#wizard').innerHTML = '<div id="wiz-panel" class="wiz-panel"></div>';
    show('wizard');
    renderNav(); renderPanel();
  }

  /* Interactions */

  function say(el, msg, kind, html) {
    if (!el) { return; }
    if (html) { el.innerHTML = msg; } else { el.textContent = msg; }
    el.className = 'status' + (kind ? ' ' + kind : '');
  }
  function clock() { return new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }

  function applyInput(t) {
    var w = state.wiz, k = t.dataset.k;
    if (!w || !k) { return; }
    var a = w.a;
    if (t.type === 'radio') { a[k] = t.value; }
    else if (t.type === 'checkbox') { a[k] = $$('input[data-k="' + k + '"]:checked', $('#wiz-panel')).map(function (i) { return i.value; }); }
    else { a[k] = t.value; }
    w.ans[k === 'autre' ? 'dessert' : (k === 'aperoAutre' ? 'apero' : k)] = true;
    persistAns(w);
    w.dirty = true;
    renderNav();
  }

  /* Enregistrement : fenêtre modale */

  var saving = false;
  function dlg() { return $('#save-dialog'); }
  function dlgSet(o) {
    $('#save-spinner').hidden = !o.spinner;
    $('#save-title').textContent = o.title;
    $('#save-msg').textContent = o.msg || '';
    var miss = $('#save-miss');
    miss.innerHTML = (o.miss || []).map(function (k) { return '<li>' + esc(LABEL[k]) + '</li>'; }).join('');
    miss.hidden = !(o.miss && o.miss.length);
    $('#save-actions').innerHTML = (o.actions || []).map(function (a) {
      return '<button type="button" class="btn ' + (a.primary ? 'btn-primary' : 'btn-secondary') + '" data-dlg="' + a.id + '">' + esc(a.label) + '</button>';
    }).join('');
    $('#save-dialog').dataset.state = o.state || '';
  }
  function confetti() {
    var box = $('#confetti');
    box.innerHTML = '';
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { return; }
    var colors = ['var(--brand-primary)', 'var(--brand-complementary)', 'var(--foreground-default)', 'var(--foreground-subtle)', 'var(--border-subtle)'];
    var shapes = [
      function (c) { return '<rect x="1" y="2" width="10" height="8" rx="1" fill="' + c + '"/>'; },
      function (c) { return '<circle cx="6" cy="6" r="5" fill="' + c + '"/>'; },
      function (c) { return '<polygon points="6,1 11,11 1,11" fill="' + c + '"/>'; },
      function (c) { return '<path d="M1 3c3-3 7 3 10 0v3c-3 3-7-3-10 0z" fill="' + c + '"/>'; }
    ];
    var r = function (a, b) { return a + Math.random() * (b - a); };
    var html = '';
    for (var i = 0; i < 80; i++) {
      var size = Math.round(r(10, 20)), c = colors[i % colors.length];
      html += '<svg class="confetto" viewBox="0 0 12 12" width="' + size + '" height="' + size + '" focusable="false" aria-hidden="true" style="left:' + r(0, 100).toFixed(1) +
        '%;--dx:' + Math.round(r(-120, 120)) + 'px;--rot:' + Math.round(r(240, 900)) + 'deg;--d:' + r(2.6, 4.6).toFixed(2) + 's;--delay:' + r(0, 1.4).toFixed(2) + 's">' +
        shapes[i % shapes.length](c) + '</svg>';
    }
    box.innerHTML = html;
    clearTimeout(confetti.t);
    confetti.t = setTimeout(function () { box.innerHTML = ''; }, 7000);
  }

  function dlgOpen() {
    var d = dlg();
    if (!d.open) { d.showModal(); }
  }

  function save() {
    var w = state.wiz;
    if (saving) { return; }
    if (!w.a.presence) {
      dlgSet({ title: 'Réponse manquante', msg: 'Répondez d’abord à la question sur la présence de ' + w.p.prenom + ' pour enregistrer.', state: 'error',
        actions: [{ id: 'close', label: 'Fermer' }, { id: 'presence', label: 'Aller à la présence', primary: true }] });
      dlgOpen(); $('#save-title').focus();
      return;
    }
    var f = famById(state.famId), payload = { action: 'save', familleId: state.famId, famille: f.nom, people: [collect(w)] };
    saving = true;
    dlgSet({ spinner: true, title: 'Enregistrement en cours', msg: 'Merci de patienter…', state: 'saving' });
    dlgOpen();
    apiSave(payload)
      .then(function () { return apiGet(); })
      .then(function (data) {
        state.remote = { people: data.people || [], familles: data.familles || [] };
        w.dirty = false;
        var miss = missingKeys(w);
        var actions = [{ id: 'list', label: 'Revenir à la liste de la famille' }];
        if (miss.length) { actions.push({ id: 'continue', label: 'Continuer les modifications', primary: true }); }
        dlgSet({ title: 'Enregistré', state: 'done', miss: miss,
          msg: 'Les réponses de ' + w.p.prenom + ' sont enregistrées à ' + clock() + '. ' +
            (miss.length ? 'Il reste ' + miss.length + (miss.length > 1 ? ' réponses à donner :' : ' réponse à donner :') : 'Toutes les réponses sont complètes.'),
          actions: actions });
        renderNav();
        renderFamilies();
        $('#save-title').focus();
        if (!miss.length) { confetti(); }
      })
      .catch(function () {
        dlgSet({ title: 'Échec de l’enregistrement', msg: 'Vos réponses restent à l’écran. Vérifiez votre connexion puis réessayez.', state: 'error',
          actions: [{ id: 'close', label: 'Fermer' }, { id: 'retry', label: 'Réessayer', primary: true }] });
        $('#save-title').focus();
      })
      .then(function () { saving = false; });
  }

  var resetTarget = null;
  function askReset(id) {
    var p = familyPeople(famById(state.famId)).filter(function (x) { return x.id === id; })[0];
    if (!p || saving) { return; }
    resetTarget = p;
    dlgSet({ title: 'Supprimer les infos de ' + p.prenom + ' ?', msg: 'Est-ce que vous êtes sûr de vouloir supprimer les infos de cette personne ?', state: 'confirm',
      actions: [{ id: 'reset-close', label: 'Annuler' }, { id: 'reset-go', label: 'Supprimer', primary: true }] });
    dlgOpen();
    var first = $('#save-actions button'); if (first) { first.focus(); }
  }
  function doReset() {
    var p = resetTarget;
    if (!p || saving) { return; }
    saving = true;
    dlgSet({ spinner: true, title: 'Suppression en cours', msg: 'Merci de patienter…', state: 'saving' });
    apiReset(p.id, state.famId)
      .then(function () { return apiGet(); })
      .then(function (data) {
        state.remote = { people: data.people || [], familles: data.familles || [] };
        try { localStorage.removeItem(ANS_KEY + p.id); } catch (e) { /* ignoré */ }
        if (p.ajoute) { state.added[state.famId] = (state.added[state.famId] || []).filter(function (x) { return x.id !== p.id; }); }
        renderPeople(); renderFamilies();
        dlgSet({ title: 'Infos supprimées', msg: 'Les infos de ' + p.prenom + ' sont supprimées.', state: 'done', actions: [{ id: 'reset-close', label: 'Fermer', primary: true }] });
        $('#save-title').focus();
      })
      .catch(function () {
        dlgSet({ title: 'Échec de la suppression', msg: 'Les infos de ' + p.prenom + ' n’ont pas été supprimées. Vérifiez votre connexion puis réessayez.', state: 'error',
          actions: [{ id: 'reset-close', label: 'Fermer' }, { id: 'reset-go', label: 'Réessayer', primary: true }] });
        $('#save-title').focus();
      })
      .then(function () { saving = false; });
  }
  function dlgAction(id) {
    var w = state.wiz;
    if (id === 'retry') { dlg().close(); save(); return; }
    if (id === 'reset-go') { doReset(); return; }
    dlg().close();
    if (id === 'reset-close') { var rb = $('#family-title'); if (rb) { rb.focus({ preventScroll: true }); } return; }
    if (id === 'list') { state.wiz = null; renderPeople(); show('people'); }
    else if (id === 'continue') { var m = missingKeys(w); goStep(m.length ? m[0] : w.step); }
    else if (id === 'presence') { goStep('presence'); }
  }

  var appSeq = 0;
  function saveAppareil() {
    var st = $('#appareil-status'), fid = state.famId, f = famById(fid);
    var ap = ($('input[name="appareil"]:checked') || {}).value || '';
    if (!ap) { return; }
    var qui = ap === 'oui' ? $('#qui').value.trim() : '';
    var seq = ++appSeq;
    say(st, 'Enregistrement en cours…', '');
    apiSave({ action: 'save', familleId: fid, famille: f.nom, people: [], appareil: { oui: ap, qui: qui } })
      .then(function () {
        var fr = famRow(fid);
        if (fr) { fr.appareil = ap; fr.qui = qui; } else { state.remote.familles.push({ familleId: fid, famille: f.nom, appareil: ap, qui: qui, maj: '' }); }
        if (seq === appSeq) { say(st, 'Enregistré automatiquement à ' + clock() + '.', 'ok'); }
      })
      .catch(function () { if (seq === appSeq) { say(st, 'Erreur : l’enregistrement a échoué. Changez le choix pour réessayer.', 'error'); } });
  }

  function selectFamily(id) {
    state.famId = id;
    renderPeople();
    show('people');
  }

  function bind() {
    $('#families').addEventListener('click', function (e) {
      var b = e.target.closest('[data-family]');
      if (b) { selectFamily(b.dataset.family); }
    });
    $('#back-family').addEventListener('click', function () { show('family'); });
    $('#logo').addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) { return; }
      e.preventDefault();
      if (!leaveOk()) { return; }
      state.wiz = null; show('family');
    });
    var people = $('#people');
    people.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pick]');
      var rs = e.target.closest('[data-reset]');
      if (rs) { askReset(rs.dataset.reset); return; }
      if (b) { openPerson(b.dataset.pick); }
      if (e.target.id === 'add-btn') { addGuest(); }
    });
    people.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.id === 'add-prenom') { e.preventDefault(); addGuest(); }
    });
    $('#back-person').addEventListener('click', function () {
      if (!leaveOk()) { return; }
      state.wiz = null; renderPeople(); show('people');
    });
    people.addEventListener('change', function (e) {
      if (e.target.name === 'appareil') { $('#qui-wrap').hidden = e.target.value !== 'oui'; if (e.target.value !== 'oui') { $('#qui').value = ''; } saveAppareil(); }
      else if (e.target.id === 'qui') { saveAppareil(); }
    });
    var quiTimer = null;
    people.addEventListener('input', function (e) {
      if (e.target.id === 'qui') { clearTimeout(quiTimer); quiTimer = setTimeout(saveAppareil, 1000); }
    });
    var wz = $('#wizard-section');
    wz.addEventListener('change', function (e) { applyInput(e.target); });
    wz.addEventListener('input', function (e) { if (e.target.type === 'text' || e.target.type === 'number') { applyInput(e.target); } });
    wz.addEventListener('click', function (e) {
      var t = e.target;
      var go = t.closest('[data-go]');
      if (go) { goStep(go.dataset.go); return; }
      if (t.closest('[data-prev]')) { step(-1); }
      else if (t.closest('[data-next]')) { step(1); }
      else if (t.closest('[data-save]')) { save(); }
    });
    window.addEventListener('beforeunload', function (e) {
      if (state.wiz && state.wiz.dirty) { e.preventDefault(); e.returnValue = ''; }
    });
    $('#retry').addEventListener('click', loadRemote);
    var d = dlg();
    d.addEventListener('click', function (e) { var b = e.target.closest('[data-dlg]'); if (b) { dlgAction(b.dataset.dlg); } });
    d.addEventListener('cancel', function (e) { if (saving) { e.preventDefault(); } });
  }

  /* Écran de chargement : 3 s maximum, puis apparition de la home de haut en bas (1 s maximum) */
  var loaderStart = performance.now(), loaderDone = false;
  function endLoader() {
    var ld = $('#loader');
    if (loaderDone || !ld) { return; }
    loaderDone = true;
    var items = $$('.hero .logo-bar, .hero .surtitle, .hero h1, .hero .subtitle, #load-error:not([hidden]), #demo-banner:not([hidden]), #families-title, #families > li');
    var step = Math.min(70, 450 / Math.max(1, items.length - 1));
    items.forEach(function (el, i) { el.style.animationDelay = Math.round(i * step) + 'ms'; el.classList.add('rise'); });
    document.body.classList.remove('is-loading');
    ld.classList.add('is-done');
    setTimeout(function () {
      ld.remove();
      items.forEach(function (el) { el.classList.remove('rise'); el.style.animationDelay = ''; });
    }, 1100);
  }
  function loaderReady() {
    var wait = Math.max(0, Math.min(loaderStart + 1900, 3000) - performance.now());
    setTimeout(endLoader, wait);
  }
  setTimeout(endLoader, Math.max(0, 3000 - performance.now()));

  function loadRemote() {
    $('#load-error').hidden = true;
    return apiGet().then(function (data) {
      state.remote = { people: data.people || [], familles: data.familles || [] };
      renderFamilies();
    }).catch(function () { $('#load-error').hidden = false; renderFamilies(); });
  }

  function init() {
    Promise.all([getJSON('menu.json'), getJSON('guests.json')]).then(function (r) {
      state.menu = r[0]; state.guests = r[1];
      $('#deadline').textContent = state.menu.deadline.label;
      $('#demo-banner').hidden = !!API_URL;
      heroHTML = $('#hero-sub').innerHTML;
      bind();
      return loadRemote().then(loaderReady);
    }).catch(function (err) {
      var msg = String(err && err.message || err);
      $('#families').innerHTML = '<li class="notice notice-error" role="alert"><p>Le menu n’a pas pu être chargé. Rechargez la page. <span class="caption">(' + esc(msg) + ')</span></p></li>';
      loaderReady();
    });
  }

  init();
})();
