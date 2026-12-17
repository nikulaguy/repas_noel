/**
 * Repas de Noël : API Google Apps Script (lecture et écriture du Sheet).
 * Déploiement : Déployer > Nouveau déploiement > Application Web
 *   Exécuter en tant que : Moi
 *   Qui a accès : Tout le monde
 * Avant le premier déploiement, exécuter une fois la fonction setup().
 */

var SHEET_ID = '1qGGq6VhgzXydS_5vs0GSWGnA-KpF91-5_dNLbVMCX1Q';

var REP = 'Reponses';
var FAM = 'Familles';
var TOT = 'Totaux';
var COU = 'Courses';

var REP_HEAD = ['id', 'familleId', 'famille', 'prenom', 'type', 'moinsDe10', 'presence', 'raclette',
  'typeRaclette', 'accessoires', 'huitres', 'foieGras', 'saumon', 'apero', 'dessert', 'dessertAutre',
  'ajoute', 'maj', 'aperoAutre', 'vin'];
var FAM_HEAD = ['familleId', 'famille', 'appareil', 'qui', 'maj'];
// Onglet Courses : une ligne par produit coché (cle = familleId|rayon|produit|quantité|unité).
var COU_HEAD = ['cle', 'familleId', 'maj', 'prix'];

var ALLOWED = {
  presence: ['oui', 'non', 'incertain'],
  raclette: ['aucune', '100 g', '200 g'],
  typeRaclette: ['Nature', 'Fumée', 'Poivre', 'Truffe'],
  accessoires: ['Jambon blanc', 'Jambon cru', 'Copa', 'Viande des Grisons', 'Rosette', 'Cornichon', 'Speck', 'Œuf'],
  huitres: [0, 6, 12],
  saumon: ['oui', 'non'],
  apero: ['Kir', 'Soupe champenoise', 'Ti Punch', 'Rosé', 'Coca', 'Ice Tea', 'Schweppes Agrumes', 'Oasis Tropical', 'Eau pétillante'],
  vin: ['Rouge', 'Blanc', 'Rosé'],
  dessert: ['Mandarine', 'Litchi', 'Mousse au chocolat', 'Financier'],
  type: ['adulte', 'enfant']
};

function ss_() { return SpreadsheetApp.openById(SHEET_ID); }

function sheet_(name, head) {
  var ss = ss_();
  var sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); }
  if (head && sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
    sh.setFrozenRows(1);
  } else if (head && sh.getLastColumn() < head.length) {
    // Feuille existante : ajoute les nouveaux en-têtes à droite, sans toucher aux colonnes existantes.
    sh.getRange(1, sh.getLastColumn() + 1, 1, head.length - sh.getLastColumn()).setValues([head.slice(sh.getLastColumn())]).setFontWeight('bold');
  }
  return sh;
}

/** À exécuter une fois depuis l'éditeur : crée les onglets et les totaux. */
function setup() {
  sheet_(REP, REP_HEAD);
  sheet_(FAM, FAM_HEAD);
  var t = sheet_(TOT, null);
  t.clear();
  var R = "Reponses!";
  var present = R + '$G:$G,"<>non"';
  var rows = [['Indicateur', 'Valeur']];
  function cnt(col, crit) { return '=COUNTIFS(' + present + ',' + R + '$' + col + ':$' + col + ',"' + crit + '")'; }
  function sum(col) { return '=SUMIFS(' + R + '$' + col + ':$' + col + ',' + present + ')'; }

  rows.push(['PRÉSENCE', '']);
  rows.push(['Présents', '=COUNTIF(' + R + '$G:$G,"oui")']);
  rows.push(['Pas encore sûrs', '=COUNTIF(' + R + '$G:$G,"incertain")']);
  rows.push(['Absents', '=COUNTIF(' + R + '$G:$G,"non")']);
  rows.push(['Familles ayant enregistré', '=COUNTA(Familles!$A$2:$A)']);
  rows.push(['Appareils à raclette proposés', '=COUNTIF(Familles!$C:$C,"oui")']);

  rows.push(['RACLETTE', '']);
  rows.push(['Petites portions (100 g)', cnt('H', '100 g')]);
  rows.push(['Grosses portions (200 g)', cnt('H', '200 g')]);
  rows.push(['Total fromage (g)', '=100*B8+200*B9']);
  ALLOWED.typeRaclette.forEach(function (v) { rows.push(['Type : ' + v, cnt('I', '*' + v + '*')]); });
  ALLOWED.accessoires.forEach(function (v) { rows.push(['Accessoire : ' + v, cnt('J', '*' + v + '*')]); });

  rows.push(['AUTRES PLATS', '']);
  rows.push(['Huîtres (pièces)', sum('K')]);
  rows.push(['Foie gras (tranches)', sum('L')]);
  rows.push(['Saumon (personnes)', cnt('M', 'oui')]);

  rows.push(['APÉRO', '']);
  ALLOWED.apero.forEach(function (v) { rows.push([v, cnt('N', '*' + v + '*')]); });

  rows.push(['VIN AU REPAS', '']);
  ALLOWED.vin.forEach(function (v) { rows.push([v, cnt('T', '*' + v + '*')]); });

  rows.push(['DESSERT', '']);
  ALLOWED.dessert.forEach(function (v) { rows.push([v, cnt('O', '*' + v + '*')]); });
  rows.push(['Autre dessert (personnes)', cnt('P', '?*')]);

  var n = rows.length;
  var values = rows.map(function (r) { return [r[0]]; });
  t.getRange(1, 1, n, 1).setValues(values);
  for (var i = 0; i < n; i++) {
    var v = rows[i][1];
    var cell = t.getRange(i + 1, 2);
    if (typeof v === 'string' && v.charAt(0) === '=') { cell.setFormula(v); } else { cell.setValue(v); }
    if (rows[i][1] === '' && i > 0) { t.getRange(i + 1, 1, 1, 2).setFontWeight('bold').setBackground('#E9F9F9'); }
  }
  t.getRange(1, 1, 1, 2).setFontWeight('bold');
  t.setColumnWidth(1, 280);
  t.setFrozenRows(1);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function list_(s) {
  return String(s || '').split(', ').filter(function (x) { return x; });
}

function doGet(e) {
  try {
    if (e && e.parameter && e.parameter.action === 'courses') {
      var cs = sheet_(COU, COU_HEAD), cl = cs.getLastRow(), done = [], prix = {};
      if (cl > 1) {
        cs.getRange(2, 1, cl - 1, COU_HEAD.length).getValues().forEach(function (r) {
          if (!r[0]) { return; }
          done.push(String(r[0]));
          if (r[3] !== '' && r[3] != null && isFinite(Number(r[3]))) { prix[String(r[0])] = Number(r[3]); }
        });
      }
      return json_({ ok: true, done: done, prix: prix });
    }
    var rep = sheet_(REP, REP_HEAD), fam = sheet_(FAM, FAM_HEAD);
    var people = [], familles = [];
    var r = rep.getLastRow(), f = fam.getLastRow();
    if (r > 1) {
      rep.getRange(2, 1, r - 1, REP_HEAD.length).getValues().forEach(function (row) {
        if (!row[0]) { return; }
        people.push({
          id: String(row[0]), familleId: String(row[1]), famille: String(row[2]), prenom: String(row[3]),
          type: String(row[4]), moinsDe10: String(row[5]), presence: String(row[6]), raclette: String(row[7]),
          typeRaclette: list_(row[8]), accessoires: list_(row[9]), huitres: Number(row[10]) || 0,
          foieGras: Number(row[11]) || 0, saumon: String(row[12]), apero: list_(row[13]),
          dessert: list_(row[14]), dessertAutre: String(row[15]), ajoute: String(row[16]), maj: String(row[17]), aperoAutre: String(row[18] || ''), vin: (row[19] === '' || row[19] == null) ? null : (String(row[19]) === 'aucun' ? [] : list_(row[19]))
        });
      });
    }
    if (f > 1) {
      fam.getRange(2, 1, f - 1, FAM_HEAD.length).getValues().forEach(function (row) {
        if (!row[0]) { return; }
        familles.push({ familleId: String(row[0]), famille: String(row[1]), appareil: String(row[2]), qui: String(row[3]), maj: String(row[4]) });
      });
    }
    return json_({ ok: true, people: people, familles: familles });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function clean_(s, max) {
  s = String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max || 200);
  if (/^[=+\-@]/.test(s)) { s = "'" + s; }
  return s;
}

function pick_(v, allowed, fallback) { return allowed.indexOf(v) >= 0 ? v : fallback; }

function pickList_(arr, allowed) {
  if (!Array.isArray(arr)) { return ''; }
  return allowed.filter(function (a) { return arr.indexOf(a) >= 0; }).join(', ');
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
  } catch (err) {
    return json_({ ok: false, error: 'busy' });
  }
  try {
    var d = JSON.parse(e.postData.contents);
    if (d.action === 'reset') {
      var rid = String(d.id || ''), rfid = String(d.familleId || '');
      if (!/^[a-z0-9\-]{3,80}$/.test(rid) || !/^[a-z0-9\-]{2,40}$/.test(rfid) || rid.indexOf(rfid + '-') !== 0) { return json_({ ok: false, error: 'id' }); }
      var rs = sheet_(REP, REP_HEAD), rl = rs.getLastRow();
      if (rl > 1) {
        var ids = rs.getRange(2, 1, rl - 1, 1).getValues();
        for (var k = ids.length - 1; k >= 0; k--) { if (String(ids[k][0]) === rid) { rs.deleteRow(k + 2); } }
      }
      return json_({ ok: true });
    }
    if (d.action === 'check') {
      var key = String(d.key || '');
      if (key.length > 300 || !/^[a-z0-9\-]{2,40}\|/.test(key) || /[\u0000-\u001f]/.test(key)) { return json_({ ok: false, error: 'key' }); }
      var hasP = d.prix !== undefined, pv = '';
      if (hasP && d.prix !== null) {
        pv = Math.round(Number(d.prix) * 100) / 100;
        if (!isFinite(pv) || pv < 0 || pv > 100000) { return json_({ ok: false, error: 'prix' }); }
      }
      var cs = sheet_(COU, COU_HEAD), cl = cs.getLastRow(), crow = 0;
      if (cl > 1) {
        var keys = cs.getRange(2, 1, cl - 1, 1).getValues();
        for (var c = 0; c < keys.length; c++) { if (String(keys[c][0]) === key) { crow = c + 2; break; } }
      }
      if (d.done) {
        if (!crow) {
          var cnow = Utilities.formatDate(new Date(), 'Europe/Paris', 'yyyy-MM-dd HH:mm:ss');
          cs.getRange(cl + 1, 1, 1, COU_HEAD.length).setValues([[key, key.split('|')[0], cnow, pv]]);
        } else if (hasP) {
          cs.getRange(crow, 4).setValue(pv);
        }
      } else if (crow) {
        cs.deleteRow(crow);
      }
      SpreadsheetApp.flush();
      return json_({ ok: true });
    }
    if (d.action !== 'save') { return json_({ ok: false, error: 'action' }); }
    var fid = String(d.familleId || '');
    if (!/^[a-z0-9\-]{2,40}$/.test(fid)) { return json_({ ok: false, error: 'familleId' }); }
    var fnom = clean_(d.famille, 80);
    var now = Utilities.formatDate(new Date(), 'Europe/Paris', 'yyyy-MM-dd HH:mm:ss');

    var rep = sheet_(REP, REP_HEAD);
    var last = rep.getLastRow();
    var index = {};
    if (last > 1) {
      rep.getRange(2, 1, last - 1, 1).getValues().forEach(function (row, i) { index[String(row[0])] = i + 2; });
    }
    var people = Array.isArray(d.people) ? d.people.slice(0, 60) : [];
    var append = [];
    people.forEach(function (p) {
      var id = String(p.id || '');
      if (!/^[a-z0-9\-]{3,80}$/.test(id) || id.indexOf(fid + '-') !== 0) { return; }
      var presence = pick_(p.presence, ALLOWED.presence, '');
      if (!presence) { return; }
      var foie = Math.max(0, Math.min(20, parseInt(p.foieGras, 10) || 0));
      var row = [
        id, fid, fnom, clean_(p.prenom, 60), pick_(p.type, ALLOWED.type, 'adulte'),
        p.moinsDe10 ? 'oui' : 'non', presence,
        pick_(p.raclette, ALLOWED.raclette, 'aucune'),
        pickList_(p.typeRaclette, ALLOWED.typeRaclette), pickList_(p.accessoires, ALLOWED.accessoires),
        ALLOWED.huitres.indexOf(Number(p.huitres)) >= 0 ? Number(p.huitres) : 0, foie,
        pick_(p.saumon, ALLOWED.saumon, 'non'),
        pickList_(p.apero, ALLOWED.apero), pickList_(p.dessert, ALLOWED.dessert), clean_(p.dessertAutre, 120),
        p.ajoute ? 'oui' : 'non', now, clean_(p.aperoAutre, 120), (Array.isArray(p.vin) ? (pickList_(p.vin, ALLOWED.vin.concat(['Oui'])) || 'aucun') : '')
      ];
      if (index[id]) {
        rep.getRange(index[id], 1, 1, REP_HEAD.length).setValues([row]);
      } else {
        append.push(row);
      }
    });
    if (append.length) {
      rep.getRange(rep.getLastRow() + 1, 1, append.length, REP_HEAD.length).setValues(append);
    }

    if (d.appareil) {
      var fam = sheet_(FAM, FAM_HEAD);
      var fl = fam.getLastRow();
      var frow = 0;
      if (fl > 1) {
        fam.getRange(2, 1, fl - 1, 1).getValues().forEach(function (r, i) { if (String(r[0]) === fid) { frow = i + 2; } });
      }
      var ap = pick_(d.appareil.oui, ['oui', 'non'], '');
      var out = [fid, fnom, ap, clean_(d.appareil.qui, 80), now];
      if (frow) { fam.getRange(frow, 1, 1, FAM_HEAD.length).setValues([out]); }
      else { fam.getRange(fl + 1, 1, 1, FAM_HEAD.length).setValues([out]); }
    }
    SpreadsheetApp.flush();
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
