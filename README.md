# Kiwi écoute

Petite app pour iPhone qui dit quoi écouter en ondes courtes selon l'heure (jour ou nuit en France), et ouvre le KiwiSDR sur la bonne fréquence, avec le bon mode et le bon zoom, ou directement avec le décodeur (FT8, fax, NAVTEX).

Elle donne aussi des liens vers d'autres récepteurs web (WebSDR, OpenWebRX), le suivi d'avions, de navires et de satellites, et des cartes en direct.

## Mettre l'app en ligne (une seule fois)

1. Sur github.com, ouvrez ce dépôt, puis **Settings**.
2. Tout en bas, dans **Danger Zone**, touchez **Change visibility** puis **Make public**. GitHub Pages gratuit ne marche qu'avec un dépôt public.
3. Dans **Settings**, ouvrez **Pages**. Dans **Source**, choisissez **Deploy from a branch**, puis la branche **main** et le dossier **/ (root)**, et touchez **Save**.
4. Après une minute environ, l'adresse de l'app s'affiche en haut de la page **Pages**. Elle ressemble à `https://votre-nom.github.io/kiwi-ecoute/`.

## L'installer sur l'iPhone

1. Ouvrez cette adresse dans **Safari**.
2. Touchez le bouton **Partager**, puis **Sur l'écran d'accueil**, puis **Ajouter**.
3. L'icône « Kiwi écoute » apparaît sur l'écran d'accueil. Elle s'ouvre comme une app, même sans connexion pour le guide lui-même.

## Bon à savoir

- Chaque lien s'ouvre d'un toucher dans Safari.
- Sur le KiwiSDR, touchez l'écran une fois pour lancer le son. Si Safari affiche « connexion non sécurisée », touchez **Continuer** : les KiwiSDR n'utilisent pas le https.
- Pour modifier les fréquences ou les récepteurs, tout est dans `index.html`, dans les listes `ITEMS`, `RXS` et `SITES`.
- La section « Autour d'Issy » ouvre au choix le récepteur OpenWebRX VHF/UHF de F5NKP à Issy (port 8173) ou celui de F1UBL à Maurepas, et renvoie vers LiveATC pour les avions. Les fréquences sont dans la liste `VITEMS`, les récepteurs dans `VHFS`.

## Radio en un bouton (Mac mini, dossier `mac/`)

Une page à gros boutons qui écoute avec la clé RTL-SDR branchée sur le Mac mini : radios FM de Paris, ATIS d'Orly, relais d'Issy, et « Trouver quelqu'un » qui surveille 73 canaux radioamateurs à la fois (144,900 à 145,800 MHz ; un 2e bouton fait 430,000 à 430,800 MHz) et vérifie en silence que c'est une voix avant de la faire entendre (le journal note chaque voix et chaque parasite). Les boutons « ondes courtes » ouvrent un KiwiSDR en ligne, en LSB ou USB.

- Installation : `mac/installer.sh` (service `fr.roxy.radio`, port 8090, fichiers dans `~/radio`, icône « Radio » sur le bureau, journal `~/Library/Logs/radio.log`).
- Une seule application peut utiliser la clé. Pendant l'écoute, les relevés météo (rtl_433) attendent ; ils reprennent dès « Arrêter », 8 secondes après la fermeture de la page, ou au bout de 2 heures.
- Les boutons sont dans les listes `FM`, `AIR`, `HAM` et `RELAIS` en haut de `mac/radio.py`.
- Onglet Avions : `readsb` (Homebrew) décode les avions à 1090 MHz ; carte Leaflet / OpenStreetMap centrée sur Issy. Antenne : la petite noire, ou la métallique rentrée à 7 cm.
- Onglet Météo : lit `~/rtl433/mesures.jsonl` (24 dernières heures), que `~/rtl433/releve.sh` remplit avec une sortie de plus : `-F "json:$HOME/rtl433/mesures.jsonl"`. Les noms des thermomètres sont dans `SENSORS` (`mac/radio.py`).
- La page marche aussi sur l'iPhone, sur le Wi-Fi de la maison. Elle n'a pas de mot de passe.

## Fichiers

- `index.html` : l'app entière.
- `manifest.webmanifest`, `icon-*.png`, `apple-touch-icon.png` : nom et icône sur l'écran d'accueil.
- `sw.js` : garde l'app disponible hors connexion.
