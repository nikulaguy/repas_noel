(function () {
  'use strict';

  var API_URL = (window.CONFIG && window.CONFIG.API_URL) || '';
  var DEMO_KEY = 'noel-demo-v1';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }

  var state = { menu: null, guests: null, remote: { people: [], familles: [] }, famId: null };

  /* Accès aux données */

  function getJSON(url) {
    return fetch(url).then(function (r) { if (!r.ok) { throw new Error(url); } return r.json(); });
  }

  function demoLoad() {
    try { return JSON.parse(localStorage.getItem(DEMO_KEY)) || { people: [], familles: [] }; }
    catch (e) { return { people: [], familles: [] }; }
  }

  function toRow(p, fid, fnom) {
    return {
      id: p.id, familleId: fid, famille: fnom, prenom: p.prenom, type: p.type,
      moinsDe10: p.moinsDe10 ? 'oui' : 'non', presence: p.presence, raclette: p.raclette,
      typeRaclette: p.typeRaclette, accessoires: p.accessoires, huitres: p.huitres, foieGras: p.foieGras,
      saumon: p.saumon, apero: p.apero, dessert: p.dessert, dessertAutre: p.dessertAutre,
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
    return known.concat(extra);
  }

  function answersOf(p) {
    var r = rowOf(p.id);
    if (r) {
      return { presence: r.presence, raclette: r.raclette || 'aucune', types: r.typeRaclette || [], acc: r.accessoires || [],
        huitres: Number(r.huitres) || 0, foie: Number(r.foieGras) || 0, saumon: r.saumon || 'non',
        apero: r.apero || [], dessert: r.dessert || [], autre: r.dessertAutre || '' };
    }
    return { presence: p.presenceAConfirmer ? 'incertain' : '', raclette: 'aucune', types: [], acc: [], huitres: 0, foie: 0,
      saumon: 'non', apero: [], dessert: [], autre: '' };
  }

  var PRESENCE_LABEL = { '': 'À renseigner', oui: 'Présent', non: 'Absent', incertain: 'Pas encore sûr' };

  /* Rendu : familles */

  function renderFamilies() {
    var ul = $('#families');
    ul.innerHTML = state.guests.familles.map(function (f) {
      var people = familyPeople(f);
      var done = people.filter(function (p) { return rowOf(p.id); }).length;
      var cls = done > 0 ? 'family-status done' : 'family-status';
      var txt = done > 0 ? done + ' sur ' + people.length + ' renseignés' : 'Aucune réponse enregistrée';
      return '<li><button type="button" class="family-card" data-family="' + esc(f.id) + '"' +
        (state.famId === f.id ? ' aria-current="true"' : '') + '>' +
        '<span class="family-name">' + esc(f.nom) + '</span>' +
        '<span class="' + cls + '">' + esc(txt) + '</span></button></li>';
    }).join('');
    ul.setAttribute('aria-busy', 'false');
  }

  /* Rendu : formulaire famille */

  function radio(name, val, label, checked) {
    return '<label class="choice"><input type="radio" name="' + esc(name) + '" value="' + esc(val) + '"' + (checked ? ' checked' : '') + '><span>' + esc(label) + '</span></label>';
  }
  function check(name, val, label, checked) {
    return '<label class="choice"><input type="checkbox" name="' + esc(name) + '" value="' + esc(val) + '"' + (checked ? ' checked' : '') + '><span>' + esc(label) + '</span></label>';
  }

  function personHTML(p, a) {
    var m = state.menu, id = p.id;
    var n = function (k) { return id + '__' + k; };
    var showChoices = a.presence === 'oui' || a.presence === 'incertain';
    var showExtra = a.raclette !== 'aucune';
    var meta = [p.type === 'enfant' ? 'Enfant' : 'Adulte'];
    if (p.moinsDe10) { meta.push('Moins de 10 ans'); }
    if (p.presenceAConfirmer) { meta.push('Présence à confirmer'); }

    var html = '<details class="person" data-person="' + esc(id) + '" data-prenom="' + esc(p.prenom) + '" data-type="' + esc(p.type) +
      '" data-moins10="' + (p.moinsDe10 ? '1' : '0') + '" data-ajoute="' + (p.ajoute ? '1' : '0') + '">' +
      '<summary><span class="person-name">' + esc(p.prenom) + '</span><span class="person-meta">' + esc(meta.join(' · ')) + '</span>' +
      '<span class="saved-flag" data-flag>' + (rowOf(id) ? 'Enregistré' : '') + '</span>' +
      '<span class="badge" data-badge data-state="' + esc(a.presence) + '">' + esc(PRESENCE_LABEL[a.presence]) + '</span></summary>' +
      '<div class="person-body">';

    html += '<fieldset class="group"><legend>Présence de ' + esc(p.prenom) + '</legend><div class="choice-row">' +
      radio(n('presence'), 'oui', 'Présent', a.presence === 'oui') +
      radio(n('presence'), 'non', 'Absent', a.presence === 'non') +
      radio(n('presence'), 'incertain', 'Pas encore sûr', a.presence === 'incertain') +
      '</div></fieldset>';
    html += '<p class="help" data-hint' + (a.presence === '' ? '' : ' hidden') + '>Indiquez d’abord la présence pour renseigner les choix.</p>';

    html += '<div class="choices" data-choices' + (showChoices ? '' : ' hidden') + '>';

    html += '<fieldset class="group"><legend>Raclette</legend><div class="choice-row">' +
      m.raclette.portions.map(function (o) { return radio(n('raclette'), o.value, o.label, a.raclette === o.value); }).join('') +
      '</div>' +
      '<div data-raclette-extra' + (showExtra ? '' : ' hidden') + ' class="group">' +
      '<fieldset class="subgroup"><legend>Type de raclette (plusieurs choix possibles)</legend><div class="choice-row">' +
      m.raclette.types.map(function (t) { return check(n('types'), t, t, a.types.indexOf(t) >= 0); }).join('') + '</div></fieldset>' +
      '<fieldset class="subgroup"><legend>Accessoires (plusieurs choix possibles)</legend><div class="choice-row">' +
      m.raclette.accessoires.map(function (t) { return check(n('acc'), t, t, a.acc.indexOf(t) >= 0); }).join('') + '</div></fieldset>' +
      '</div></fieldset>';

    html += '<fieldset class="group"><legend>Huîtres</legend><div class="choice-row">' +
      m.huitres.map(function (o) { return radio(n('huitres'), o.value, o.label, a.huitres === o.value); }).join('') +
      '</div></fieldset>';

    html += '<div class="field"><label for="' + esc(n('foie')) + '" class="group-title">Foie gras (nombre de tranches)</label>' +
      '<div class="stepper"><button type="button" data-step="-1" aria-label="Retirer une tranche pour ' + esc(p.prenom) + '">−</button>' +
      '<input type="number" id="' + esc(n('foie')) + '" name="' + esc(n('foie')) + '" min="0" max="' + m.foieGras.max + '" inputmode="numeric" value="' + a.foie + '">' +
      '<button type="button" data-step="1" aria-label="Ajouter une tranche pour ' + esc(p.prenom) + '">+</button></div></div>';

    html += '<fieldset class="group"><legend>Saumon</legend><div class="choice-row">' +
      radio(n('saumon'), 'oui', 'Oui', a.saumon === 'oui') + radio(n('saumon'), 'non', 'Non', a.saumon !== 'oui') +
      '</div></fieldset>';

    html += '<fieldset class="group"><legend>Apéro (plusieurs choix possibles)</legend>' +
      '<div class="choice-row">' + m.apero.boissons.map(function (t) { return check(n('apero'), t, t, a.apero.indexOf(t) >= 0); }).join('') + '</div>' +
      '<fieldset class="subgroup"><legend>Softs</legend><div class="choice-row">' +
      m.apero.softs.map(function (t) { return check(n('apero'), t, t, a.apero.indexOf(t) >= 0); }).join('') + '</div></fieldset></fieldset>';

    html += '<fieldset class="group"><legend>Dessert (plusieurs choix possibles)</legend><div class="choice-row">' +
      m.dessert.map(function (t) { return check(n('dessert'), t, t, a.dessert.indexOf(t) >= 0); }).join('') + '</div>' +
      '<div class="field"><label for="' + esc(n('autre')) + '">Autre dessert, précisez</label>' +
      '<input type="text" id="' + esc(n('autre')) + '" name="' + esc(n('autre')) + '" maxlength="120" autocomplete="off" value="' + esc(a.autre) + '"></div></fieldset>';

    html += '</div>';
    html += '<div class="person-actions"><button type="button" class="btn btn-primary" data-save-person>Enregistrez ' + esc(p.prenom) + '</button>' +
      '<p class="status" data-person-status role="status" aria-live="polite"></p>' +
      '<p class="status warn" data-warn role="status" aria-live="polite" hidden></p></div>';
    html += '</div></details>';
    return html;
  }

  function renderFamily(famId) {
    var f = famById(famId);
    state.famId = famId;
    var people = familyPeople(f);
    var ad = people.filter(function (p) { return p.type === 'adulte'; });
    var en = people.filter(function (p) { return p.type === 'enfant'; });
    var fr = famRow(famId) || { appareil: '', qui: '' };

    var html = '<fieldset class="group" id="appareil-group"><legend>Appareil à raclette</legend>' +
      '<p class="help">Une personne de la famille peut-elle en apporter un ?</p>' +
      '<div class="choice-row">' + radio('appareil', 'oui', 'Oui', fr.appareil === 'oui') + radio('appareil', 'non', 'Non', fr.appareil === 'non') + '</div>' +
      '<div class="field" id="qui-wrap"' + (fr.appareil === 'oui' ? '' : ' hidden') + '><label for="qui">Qui l’apporte ?</label>' +
      '<input type="text" id="qui" name="qui" maxlength="80" autocomplete="off" value="' + esc(fr.qui) + '"></div>' +
      '<div class="person-actions"><button type="button" class="btn btn-primary" data-save-appareil>Enregistrez l\u2019appareil</button>' +
      '<p class="status" id="appareil-status" role="status" aria-live="polite"></p></div></fieldset>';

    html += '<div class="people-block"><h3>Adultes (<span data-count="adulte">' + ad.length + '</span>)</h3><div class="people" data-group="adulte">' +
      ad.map(function (p) { return personHTML(p, answersOf(p)); }).join('') + '</div></div>';
    html += '<div class="people-block"><h3>Enfants (<span data-count="enfant">' + en.length + '</span>)</h3><div class="people" data-group="enfant">' +
      en.map(function (p) { return personHTML(p, answersOf(p)); }).join('') + '</div></div>';

    html += '<fieldset class="add-guest"><legend class="group-title">Un invité manque ?</legend><div class="add-row">' +
      '<div class="field"><label for="add-prenom">Prénom</label><input type="text" id="add-prenom" maxlength="60" autocomplete="off"></div>' +
      '<fieldset class="group"><legend class="help">Type</legend><div class="choice-row">' +
      radio('add-type', 'adulte', 'Adulte', true) + radio('add-type', 'enfant', 'Enfant', false) + '</div></fieldset>' +
      '<button type="button" class="btn btn-secondary" id="add-btn">Ajoutez cet invité</button></div>' +
      '<p class="help" id="add-msg" role="status"></p></fieldset>';

    var form = $('#family-form');
    form.innerHTML = html;
    form.dataset.family = famId;
    refreshBanner();
    $('#family-title').textContent = f.nom;
    $('#family-section').hidden = false;
    renderFamilies();
  }

  /* Interactions */

  function valOf(el, k) {
    var c = el.querySelector('input[name="' + el.dataset.person + '__' + k + '"]:checked');
    return c ? c.value : '';
  }
  function valsOf(el, k) {
    return $$('input[name="' + el.dataset.person + '__' + k + '"]:checked', el).map(function (i) { return i.value; });
  }

  function syncPerson(el) {
    var pres = valOf(el, 'presence');
    var showChoices = pres === 'oui' || pres === 'incertain';
    $('[data-choices]', el).hidden = !showChoices;
    $('[data-hint]', el).hidden = pres !== '';
    $('[data-raclette-extra]', el).hidden = valOf(el, 'raclette') === 'aucune' || valOf(el, 'raclette') === '';
    var b = $('[data-badge]', el);
    b.textContent = PRESENCE_LABEL[pres];
    b.dataset.state = pres;
  }

  function collectPerson(el) {
    var pres = valOf(el, 'presence');
    var off = pres === 'non';
    var foieEl = el.querySelector('input[name="' + el.dataset.person + '__foie"]');
    var max = state.menu.foieGras.max;
    return {
      id: el.dataset.person, prenom: el.dataset.prenom, type: el.dataset.type,
      moinsDe10: el.dataset.moins10 === '1', ajoute: el.dataset.ajoute === '1', presence: pres,
      raclette: off ? 'aucune' : (valOf(el, 'raclette') || 'aucune'),
      typeRaclette: off ? [] : valsOf(el, 'types'), accessoires: off ? [] : valsOf(el, 'acc'),
      huitres: off ? 0 : Number(valOf(el, 'huitres')) || 0,
      foieGras: off ? 0 : Math.max(0, Math.min(max, parseInt(foieEl.value, 10) || 0)),
      saumon: off ? 'non' : (valOf(el, 'saumon') || 'non'),
      apero: off ? [] : valsOf(el, 'apero'), dessert: off ? [] : valsOf(el, 'dessert'),
      dessertAutre: off ? '' : el.querySelector('input[name="' + el.dataset.person + '__autre"]').value.trim()
    };
  }

  function say(el, msg, kind) {
    if (!el) { return; }
    el.textContent = msg;
    el.className = 'status' + (kind ? ' ' + kind : '');
  }
  function clock() { return new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
  function setFlag(el, text) { var f = $('[data-flag]', el); if (f) { f.textContent = text; } }
  function markDirty(el) {
    if (!el) { return; }
    el.dataset.dirty = '1';
    setFlag(el, 'Non enregistré');
    say($('[data-person-status]', el), '', '');
    refreshBanner();
  }
  function anyDirty() { return !!document.querySelector('[data-dirty="1"]'); }

  function missingOf(el) {
    var p = collectPerson(el), out = [];
    if (!p.presence) { return ['la présence']; }
    if (p.presence === 'non') { return out; }
    if (p.raclette !== 'aucune' && !p.typeRaclette.length) { out.push('le type de raclette'); }
    if (p.raclette === 'aucune' && !p.huitres && !p.foieGras && p.saumon !== 'oui' && !p.apero.length && !p.dessert.length && !p.dessertAutre) {
      out.push('aucun choix n\u2019est renseigné (tout est à zéro)');
    }
    return out;
  }
  function refreshWarn(el) {
    var w = $('[data-warn]', el), parts = [], prenom = el.dataset.prenom;
    if (el.dataset.dirty === '1') { parts.push('Attention : les choix de ' + prenom + ' ne sont pas enregistrés.'); }
    var miss = missingOf(el);
    if (miss.length) { parts.push('À vérifier : ' + miss.join(', ') + '.'); }
    w.textContent = parts.join(' ');
    w.hidden = !parts.length;
    refreshBanner();
  }
  function refreshBanner() {
    var b = $('#unsaved-banner');
    var names = $$('[data-person][data-dirty="1"]').map(function (e) { return e.dataset.prenom; });
    var g = $('#appareil-group');
    if (g && g.dataset.dirty === '1') { names.push('l\u2019appareil à raclette'); }
    b.textContent = names.length ? 'Attention : non enregistré pour ' + names.join(', ') + '. Utilisez le bouton Enregistrez de chaque personne.' : '';
    b.hidden = !names.length;
  }

  function slug(s) {
    return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  function addGuest() {
    var input = $('#add-prenom');
    var prenom = input.value.trim();
    var msg = $('#add-msg');
    if (!prenom) { msg.textContent = 'Erreur : saisissez un prénom.'; input.focus(); return; }
    var type = ($('input[name="add-type"]:checked') || {}).value || 'adulte';
    var fid = state.famId;
    var id = fid + '-ajout-' + slug(prenom) + '-' + Math.random().toString(36).slice(2, 6);
    var p = { id: id, prenom: prenom, type: type, moinsDe10: false, presenceAConfirmer: false, ajoute: true };
    var group = $('[data-group="' + type + '"]');
    group.insertAdjacentHTML('beforeend', personHTML(p, answersOf(p)));
    var el = group.lastElementChild;
    el.open = true;
    var count = $('[data-count="' + type + '"]');
    count.textContent = String(Number(count.textContent) + 1);
    input.value = '';
    msg.textContent = prenom + ' ajouté. Renseignez ses choix puis enregistrez.';
    markDirty(el);
    refreshWarn(el);
    var first = el.querySelector('input');
    if (first) { first.focus(); }
  }

  function savePerson(el) {
    var btn = $('[data-save-person]', el), st = $('[data-person-status]', el);
    if (btn.getAttribute('aria-disabled') === 'true') { return; }
    var p = collectPerson(el);
    if (!p.presence) {
      say(st, 'Erreur : indiquez d\u2019abord la présence de ' + p.prenom + '.', 'error');
      refreshWarn(el);
      return;
    }
    var f = famById(state.famId);
    btn.setAttribute('aria-disabled', 'true');
    say(st, 'Enregistrement en cours…', '');
    apiSave({ action: 'save', familleId: state.famId, famille: f.nom, people: [p] })
      .then(function () { return apiGet(); })
      .then(function (data) {
        state.remote = { people: data.people || [], familles: data.familles || [] };
        delete el.dataset.dirty;
        setFlag(el, 'Enregistré');
        var miss = missingOf(el);
        say(st, p.prenom + ' est enregistré à ' + clock() + (miss.length ? ', mais à vérifier : ' + miss.join(', ') + '.' : '. Vous pouvez modifier à tout moment.'), miss.length ? 'warn' : 'ok');
        refreshWarn(el);
        renderFamilies();
      })
      .catch(function () {
        say(st, 'Erreur : l\u2019enregistrement a échoué. Les choix restent à l\u2019écran, réessayez.', 'error');
      })
      .then(function () { btn.removeAttribute('aria-disabled'); });
  }

  function saveAppareil() {
    var btn = $('[data-save-appareil]'), st = $('#appareil-status'), grp = $('#appareil-group');
    if (btn.getAttribute('aria-disabled') === 'true') { return; }
    var ap = ($('input[name="appareil"]:checked') || {}).value || '';
    if (!ap) { say(st, 'Erreur : répondez Oui ou Non.', 'error'); return; }
    var f = famById(state.famId);
    btn.setAttribute('aria-disabled', 'true');
    say(st, 'Enregistrement en cours…', '');
    apiSave({ action: 'save', familleId: state.famId, famille: f.nom, people: [], appareil: { oui: ap, qui: ap === 'oui' ? $('#qui').value.trim() : '' } })
      .then(function () { return apiGet(); })
      .then(function (data) {
        state.remote = { people: data.people || [], familles: data.familles || [] };
        delete grp.dataset.dirty;
        say(st, 'Appareil enregistré à ' + clock() + '.', 'ok');
        refreshBanner();
      })
      .catch(function () { say(st, 'Erreur : l\u2019enregistrement a échoué, réessayez.', 'error'); })
      .then(function () { btn.removeAttribute('aria-disabled'); });
  }

  function selectFamily(id) {
    if (id === state.famId) { $('#family-title').focus(); return; }
    if (anyDirty() && !window.confirm('Des modifications ne sont pas enregistrées. Changer de famille quand même ?')) { return; }
    renderFamily(id);
    var h = $('#family-title');
    $('#family-section').scrollIntoView({ block: 'start' });
    h.focus({ preventScroll: true });
  }

  function bind() {
    $('#families').addEventListener('click', function (e) {
      var b = e.target.closest('[data-family]');
      if (b) { selectFamily(b.dataset.family); }
    });
    var form = $('#family-form');
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    function touch(t) {
      var person = t.closest('[data-person]');
      if (person) { markDirty(person); return; }
      var grp = t.closest('#appareil-group');
      if (grp) { grp.dataset.dirty = '1'; say($('#appareil-status'), '', ''); refreshBanner(); }
    }
    form.addEventListener('change', function (e) {
      var person = e.target.closest('[data-person]');
      if (person) { syncPerson(person); }
      if (e.target.name === 'appareil') { $('#qui-wrap').hidden = e.target.value !== 'oui'; }
      touch(e.target);
      if (person) { refreshWarn(person); }
    });
    form.addEventListener('input', function (e) { touch(e.target); });
    form.addEventListener('click', function (e) {
      var step = e.target.closest('[data-step]');
      if (step) {
        var input = step.parentElement.querySelector('input');
        var max = state.menu.foieGras.max;
        input.value = Math.max(0, Math.min(max, (parseInt(input.value, 10) || 0) + Number(step.dataset.step)));
        touch(step);
        refreshWarn(step.closest('[data-person]'));
      }
      var sp = e.target.closest('[data-save-person]');
      if (sp) { savePerson(sp.closest('[data-person]')); }
      if (e.target.closest('[data-save-appareil]')) { saveAppareil(); }
      if (e.target.id === 'add-btn') { addGuest(); }
    });
    form.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.id === 'add-prenom') { e.preventDefault(); addGuest(); }
    });
    window.addEventListener('beforeunload', function (e) {
      if (anyDirty()) { e.preventDefault(); e.returnValue = ''; }
    });
    $('#retry').addEventListener('click', loadRemote);
  }

  function loadRemote() {
    $('#load-error').hidden = true;
    return apiGet().then(function (data) {
      state.remote = { people: data.people || [], familles: data.familles || [] };
      renderFamilies();
    }).catch(function () { $('#load-error').hidden = false; });
  }

  function init() {
    Promise.all([getJSON('menu.json'), getJSON('guests.json')]).then(function (r) {
      state.menu = r[0]; state.guests = r[1];
      $('#deadline').textContent = state.menu.deadline.label;
      $('#deadline-footer').textContent = state.menu.deadline.label;
      $('#demo-banner').hidden = !!API_URL;
      renderFamilies();
      bind();
      return loadRemote();
    }).catch(function () {
      $('#families').innerHTML = '<li class="notice notice-error" role="alert"><p>Le menu n’a pas pu être chargé. Rechargez la page.</p></li>';
    });
  }

  init();
})();
