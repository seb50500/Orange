# 📦 Pool Matériel

Application web (PWA) pour gérer le matériel de pool d'une équipe (~10 personnes) :
QR codes collés sur le matériel, scan avec le téléphone pour emprunter/rendre,
et tableau récapitulatif de la tournée du matériel.

## Fonctionnalités

- 📷 **Scan QR** : la caméra du téléphone lit le QR collé sur le matériel et ouvre sa fiche (emprunt ou retour en 1 clic).
- 📋 **Récapitulatif de tournée** : tableau de tout le matériel avec statut (disponible / sorti / en retard), emprunteur, date de sortie et retour prévu. Export CSV.
- 🧰 **Gestion du matériel** : ajout, modification, suppression, codes `PM-0001`… attribués automatiquement.
- 👥 **Équipe** : liste des membres ; chacun s'identifie sur son téléphone (mémorisé localement).
- 🕘 **Historique** : tous les emprunts, filtrables (en cours / en retard / tous).
- 🏷️ **Étiquettes QR** : grille d'étiquettes à imprimer (le QR contient l'URL directe vers la fiche du matériel).
- ⚠️ **Alertes retard** : badge rouge quand la date de retour prévue est dépassée.
- 📲 **PWA** : installable sur l'écran d'accueil, interface mise en cache pour fonctionner hors ligne (les données restent sur le serveur).

## Démarrage

```bash
npm install
npm start
```

L'application tourne sur `http://localhost:3000`.

### Accès depuis les téléphones de l'équipe

Le serveur écoute sur toutes les interfaces : récupérez l'adresse IP du PC/serveur
(ex : `192.168.1.42`) et ouvrez `http://192.168.1.42:3000` sur chaque téléphone.
Pensez à autoriser le port 3000 dans le pare-feu si besoin.

Pour un serveur déjà déployé derrière HTTPS, les QR générés utiliseront
automatiquement l'adresse du serveur.

## Mise en route

1. Onglet **Équipe** : ajoutez les membres.
2. Onglet **Matériel** : ajoutez le matériel (nom, catégorie, description).
3. Onglet **Étiquettes** : imprimez les QR et collez-les sur le matériel.
4. Chaque membre s'identifie (bouton en haut à droite) puis utilise l'onglet **Scanner**.

## Base de données

SQLite, fichier `data/pool.db` (créé automatiquement). Sauvegardez ce fichier pour
sauvegarder toutes les données.

## Structure

```
server.js        API HTTP + génération des QR (endpoint /qr/<code>.png)
db.js            Schéma SQLite (membres, materiel, emprunts)
public/          Interface (HTML/CSS/JS vanilla, sans build)
scripts/         Génération des icônes PWA
```
