# ENSIO – Outils chantier

Une seule appli, installable sur l'écran d'accueil du téléphone, qui fonctionne hors ligne.

- **Accueil** (`index.html`) : deux choix.
  - **Rapport photo / Marquage-piquetage / Remise d'ouvrage** : ouvre trois cases.
    1. **Rapport photo** (`photo.html`) : ton appli DOE, inchangée (dossiers photos légendées, PDF, Word, envoi par e-mail).
    2. **Marquage-piquetage** (`mp.html`) : attestation simplifiée d'après le modèle Enedis (informations, qualification,
       réseaux et exploitants, photos, commentaires), PDF, Word et envoi par e-mail.
    3. **Remise d'ouvrage** (`ro.html`) : une saisie, trois PDF : attestation d'achèvement de travaux (avec le schéma),
       attestation de continuité, tableau des terres.
  - **Déboursé Enedis** (`debourse.html`) : le déboursé, avec tes chantiers déjà saisis.

## Remise d'ouvrage : comment ça marche

- **Points** : un par coffret, REMBT, poste… (repère, type, situation du câble : étiqueté, raccordé, en attente,
  épanoui, capoté). Le texte affiché sur le schéma se remplit tout seul et reste modifiable.
- **Câbles** : entre deux points, avec le câble et le mode (tranchée ou déroulage). Pour une dérivation, branche un
  deuxième câble depuis le même point (bouton « + Câble depuis … vers un nouveau point »).
- Le **schéma** se dessine tout seul, la **consistance des travaux** se rédige toute seule (modifiable), le tableau de
  **continuité** reprend les câbles, le tableau des **terres** reprend les mesures saisies.
- **Réglages** (en bas de page) : signature par ton nom écrit ou par une image de ta signature (gardée sur
  l'appareil), logo ENSIO, autre logo ou sans logo.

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
Le fichier `apps-script-Code.gs` a été mis à jour :
- l'e-mail de la remise d'ouvrage contient **les 3 PDF** (avec l'ancien script, seule l'attestation d'achèvement part) ;
- l'objet de l'e-mail indique le type de document (marquage-piquetage, remise d'ouvrage).

Pour en profiter, recolle-le dans ton script Google et redéploie-le
(Déployer → Gérer les déploiements → modifier → nouvelle version).

## Mises à jour

À chaque nouvelle version des fichiers, le numéro `CACHE` en haut de `sw.js` doit changer
(ensio-v1, ensio-v2…) pour que les téléphones récupèrent la nouvelle version.

## Processus opératoire TST et OTST (ajoutés le 18/12)
- `po.html` + `po.js` : processus opératoire TST (dossier, GPS, type de chantier, phases TST / hors tension modifiables).
- `otst.html` + `otst.js` : OTST ENSIO SUD (types de travaux, IPS/ITST, ATST, terrassement, risques, intervenants mémorisés).
- `common.js` et `forms.css` : fichiers communs à ces deux formulaires.
Les deux produisent un PDF (aperçu avant enregistrement), fonctionnent hors ligne et utilisent la même adresse d'envoi que les autres documents.

## Déboursé : import d'un chiffrage client (21/12)
- Bouton « Importer un chiffrage » : lit les relevés contradictoires Excel du client (.xls/.xlsx, premier onglet), reconnaît la série et chaque code article, et préremplit le Prévu.
- `xlsx.full.min.js` : lecteur de fichiers Excel utilisé par cet import (à déposer avec le reste du site).
- Lots 3 et 4 : prix hors série et déroulage 4 / 7 points, à choisir dans Réglages du chantier.
