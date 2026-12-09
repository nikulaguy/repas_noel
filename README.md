# Repas de Noël

Site statique (GitHub Pages) relié à un Google Sheet via Google Apps Script. Aucun compte requis pour répondre.

## Déploiement

1. **Script.** Ouvrez le Sheet, menu Extensions > Apps Script. Collez le contenu de `Code.gs`, enregistrez, puis exécutez la fonction `setup` (autorisez l'accès). Elle crée les onglets `Reponses`, `Familles` et `Totaux`.
2. **Web App.** Déployer > Nouveau déploiement > type Application Web. Exécuter en tant que : Moi. Qui a accès : Tout le monde. Copiez l'URL qui se termine par `/exec`.
3. **Configuration.** Collez cette URL dans `config.js` (`API_URL`).
4. **Publication.** Poussez le contenu de ce dossier à la racine de la branche `main` du dépôt `nikulaguy/repas_noel`. Settings > Pages > Deploy from a branch > `main` / `/ (root)`.
5. **Test.** Ouvrez l'URL Pages, enregistrez une réponse, vérifiez qu'une ligne apparaît dans l'onglet `Reponses`.

Toute modification de `Code.gs` demande un nouveau déploiement : Déployer > Gérer les déploiements > Modifier > Nouvelle version.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html`, `style.css`, `app.js` | Page, DA Frontguys (tokens du design system), logique |
| `menu.json` | Menu et options (modifiable sans toucher au code) |
| `guests.json` | Familles et invités |
| `config.js` | URL de l'API Apps Script |
| `Code.gs` | API de lecture et d'écriture du Sheet |
| `fonts/` | Reddit Sans auto-hébergée (licence OFL). Le logotype (index.html) est un SVG dont les lettres sont des tracés issus de Bowlby One (OFL) et Permanent Marker (Apache 2.0) |

Sans URL dans `config.js`, la page tourne en mode démonstration (stockage local au navigateur).

## Données

Onglet `Reponses` : une ligne par personne. Onglet `Familles` : appareil à raclette. Onglet `Totaux` : formules (présence, raclette en grammes, accessoires, huîtres, foie gras, saumon, apéro, desserts). Les personnes absentes sont exclues des totaux, les « pas encore sûr » sont incluses.

## Points de vigilance

- `guests.json` est public avec la page (prénoms uniquement).
- N'importe qui avec le lien peut modifier n'importe quelle famille (choix assumé).
- Le script s'exécute avec votre compte : le Sheet peut rester en accès restreint, le partage « tous les utilisateurs peuvent modifier » n'est pas nécessaire.
