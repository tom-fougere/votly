# Votly — sondages en direct

Application web sans compte pour les animateurs et les participants. Le serveur est nécessaire pour partager une session entre téléphones et recevoir les réponses en direct.

## Démarrer

1. Installer Node.js (version 18 ou plus récente).
2. Dans ce dossier, lancer `npm install` une fois.
3. Lancer `npm start`.
4. Ouvrir `http://localhost:3000` sur l’ordinateur de l’animateur.

Pour rejoindre depuis des téléphones sur le même réseau Wi-Fi, ouvrez l’application sur l’ordinateur avec son adresse réseau locale, par exemple `http://192.168.1.20:3000`, puis créez le sondage. Le QR code utilisera cette adresse. Le pare-feu de l’ordinateur doit autoriser Node.js sur le réseau privé.

Pour des participants hors de ce réseau, le serveur doit être hébergé sur une adresse publique avec HTTPS et WebSocket activé. Le code court saisi manuellement et le QR code ouvrent la même session. Après les questions, la page de présentation affiche la question en cours, les réponses reçues, le bouton de passage ou le compte à rebours. À la fin, l’animateur peut consulter le tableau complet et le télécharger au format CSV.

## Données et sauvegarde

L’application n’utilise pas de base de données. Le serveur écrit les sessions en direct et les votes dans `sessions.json`, puis les recharge après redémarrage. Les sondages préparés et leurs résultats terminés sont conservés localement dans le navigateur. Depuis l’accueil, utilisez « Exporter le sondage » pour télécharger un fichier JSON complet, puis « Importer un sondage » pour le réutiliser sur une autre session ou un autre appareil. Ce fichier contient les questions, réglages et résultats précédents. Exportez-le à nouveau après chaque nouvelle exécution pour y inclure le dernier résultat.

Pour que `sessions.json` ne grossisse pas indéfiniment, le serveur supprime automatiquement les sessions sans activité (création, vote, changement de question, fin) depuis 48 heures. Le nettoyage tourne au démarrage puis toutes les heures. Les résultats d’une session terminée sont déjà copiés dans le navigateur de l’animateur à la fin du sondage, donc ce nettoyage ne les efface pas. Le délai se règle avec la variable `VOTLY_SESSION_TTL_HOURS` (par exemple `VOTLY_SESSION_TTL_HOURS=168` pour une semaine). `VOTLY_SESSION_TTL_HOURS=0` désactive le nettoyage.

Les navigateurs gardent aussi un identifiant anonyme local pour éviter un second vote depuis le même navigateur et appareil. Effacer les données du navigateur ou utiliser un autre navigateur/appareil crée une nouvelle identité.

Le serveur est sans comptes ni authentification. Toute personne ayant le code de session peut participer. Hébergez-le sur un réseau de confiance et ne partagez le code qu’avec les participants.

## Structure du projet

```text
public/
  index.html
  sondage.html
  participant.html
  presentation.html
  assets/
    css/          styles partagés et styles des pages
    js/           stockage partagé et scripts par page
server/
  app.js             configuration HTTP et serveur WebSocket
  routes.js          routes de l’API et règles d’avancement
  session-state.js   formats d’état et diffusion WebSocket
  session-cleanup.js suppression automatique des sessions inactives
server.js             point d’entrée npm
```

Les pages publiques sont servies depuis `public/`. Le fichier `sessions.json` est créé à la racine au lancement et peut être déplacé en définissant `VOTLY_DATA_FILE`.

