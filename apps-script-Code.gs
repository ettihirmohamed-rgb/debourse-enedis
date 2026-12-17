// Script Google Apps Script : reçoit le dossier depuis l'appli et l'envoie par e-mail.
//
// MISE EN PLACE (une seule fois) :
// 1. Ouvrez https://script.google.com avec votre compte Google.
// 2. « Nouveau projet ». Supprimez le contenu existant et collez ce fichier entier.
// 3. Cliquez sur « Déployer » → « Nouveau déploiement » → type « Application Web ».
//    - Exécuter en tant que : Moi
//    - Qui a accès : Tout le monde
// 4. Autorisez les accès demandés (envoi d'e-mails).
// 5. Copiez l'URL qui se termine par /exec et collez-la dans l'appli : « Réglages d'envoi ».
//
// Limite : un compte Google gratuit peut envoyer environ 100 e-mails par jour.

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const meta = data.meta || {};
    if (!meta.email) throw new Error('adresse e-mail manquante');

    // Plusieurs fichiers (remise d'ouvrage) ou un seul (rapport photo, marquage-piquetage).
    const fichiers = (data.attachments && data.attachments.length)
      ? data.attachments
      : [{ fileName: data.fileName || 'dossier.pdf', pdfBase64: data.pdfBase64 }];
    const pdfs = fichiers.map(f => Utilities.newBlob(Utilities.base64Decode(f.pdfBase64), 'application/pdf', f.fileName || 'dossier.pdf'));

    const titre = meta.titre || 'Dossier de photos';
    const sujet = titre + ' – ' + (meta.chantier || '') + (meta.ref ? ' – ' + meta.ref : '');
    const corps =
      'Bonjour,\n\n' +
      'Veuillez trouver ci-joint : ' + titre.toLowerCase() + '.\n\n' +
      'Client : ' + (meta.client || '') + '\n' +
      'Chantier : ' + (meta.chantier || '') + '\n' +
      'Référence : ' + (meta.ref || '') + '\n' +
      'Adresse : ' + (meta.adresse || '') + '\n' +
      'Date : ' + (meta.date || '') + '\n' +
      (meta.nbPhotos ? 'Nombre de photos : ' + meta.nbPhotos + '\n' : '') + '\n' +
      (meta.obs ? 'Observations : ' + meta.obs + '\n\n' : '') +
      'Cordialement.';

    MailApp.sendEmail({
      to: meta.email,
      subject: sujet,
      body: corps,
      attachments: pdfs
    });

    return ContentService.createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, erreur: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
