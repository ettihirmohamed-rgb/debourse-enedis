# ENSIO – Outils chantier

Une seule appli, installable sur l'écran d'accueil du téléphone, qui fonctionne hors ligne.

- **Accueil** (`index.html`) : deux choix.
  - **Rapport photo / Marquage-piquetage** : ouvre deux cases.
    1. **Rapport photo** (`photo.html`) : ton appli DOE, inchangée (dossiers photos légendées, PDF, Word, envoi par e-mail).
    2. **Marquage-piquetage** (`mp.html`) : attestation simplifiée d'après le modèle Enedis (informations, qualification,
       réseaux et exploitants, photos, commentaires), PDF, Word et envoi par e-mail.
  - **Déboursé Enedis** (`debourse.html`) : le déboursé, avec tes chantiers déjà saisis.

## Mise en ligne sur GitHub (dépôt `debourse-enedis`)

1. Ouvre ton dépôt `debourse-enedis` sur GitHub.
2. **Add file → Upload files**, puis fais glisser **tous les fichiers de ce dossier** (sauf ce LISEZMOI si tu veux).
3. **Commit changes**. Le nouveau `index.html` (l'accueil) remplace l'ancien.
4. Après une à deux minutes, ton lien habituel ouvre l'accueil :
   https://ettihirmohamed-rgb.github.io/debourse-enedis/

Tes chantiers du déboursé et tes dossiers photo déjà enregistrés sur ce lien restent disponibles
(ils sont stockés dans le navigateur, pour cette adresse).

## Installation sur le téléphone

- **Android (Chrome)** : ouvrir le lien → menu ⋮ → « Installer l'application ».
- **iPhone (Safari)** : ouvrir le lien → Partager → « Sur l'écran d'accueil ».

## Envoi par e-mail

La même adresse d'envoi sert au rapport photo et au marquage-piquetage (« Réglages d'envoi »).
Le fichier `apps-script-Code.gs` a été mis à jour pour que l'objet de l'e-mail indique « Attestation de marquage-piquetage »
au lieu de « Dossier de photos ». Pour en profiter, recolle-le dans ton script Google et redéploie-le
(Déployer → Gérer les déploiements → modifier → nouvelle version). Sans cela, l'envoi fonctionne quand même.

## Mises à jour

À chaque nouvelle version des fichiers, le numéro `CACHE` en haut de `sw.js` doit changer
(ensio-v1, ensio-v2…) pour que les téléphones récupèrent la nouvelle version.
