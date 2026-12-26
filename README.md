# Kiwi écoute

**https://9wsv9ngdft-cmd.github.io/kiwi-ecoute/** : l'appli Radio en ligne, qui marche de partout, Mac éteint et sans la clé.

- `index.html` + `moteur.js` : la page et son moteur. Radios FM (leur direct sur Internet), radioamateurs du monde avec recherche automatique et « Suivant » (KiwiSDR publics), relais de la région (OpenWebRX de F1UBL, Maurepas), et l'onglet Météo : avions en 3D (airplanes.live), météo d'Issy par Open-Meteo et dernier relevé du thermomètre de dehors.
- Le décor 3D (`scene.js`, `world.js`, `pays.js`, `three.min.js`) est partagé avec la version du Mac, dans `mac/`.
- Les récepteurs publics ne parlent qu'en `ws://`, interdit depuis une page https : le Worker `wouaf-notifs` (dépôt wouaf-balades, routes `/radio/…`) fait suivre le son. Il n'accepte que les récepteurs de sa liste et que cette page. Pour ajouter un récepteur : `HOSTS` dans `moteur.js` **et** `RADIO_KIWI` dans le Worker.
- Pour changer une radio ou une fréquence : listes `FM`, `OC`, `RELAIS`, `DIFF` (recherche des radios du monde), `PAYS` (récepteurs d'autres pays) en haut de `moteur.js`.
- Réception : `classe` range les récepteurs d'après la qualité qu'ils annoncent (`snr`) ; sur une fréquence fixe, `fixe` compare jusqu'à cinq récepteurs et retient le meilleur ; `Net` enlève le souffle ; `BIPS` évite les fréquences FT8.
- `ciel.js` : « Regarde le ciel », les avions en réalité augmentée (caméra, boussole, position). Des étiquettes HTML sur la vidéo, décor 3D en pause. Téléphone baissé (`bascule`) : la caméra s'efface et la vue s'envole au-dessus de Paris, tournée comme soi (`Decor.sol`, `Decor.cap`). La position reste sur le téléphone ; à plus de 30 km d'Issy, elle est arrondie à 0,1° pour demander les avions du coin.
- `fax.js` : cartes météo marines de Hambourg (3855, 7880, 13882,5 kHz), dessinées ligne par ligne à partir du son : 120 lignes par minute, noir à 1500 Hz, blanc à 2300 Hz. `Carte` (`moteur.js`) choisit le récepteur au signal le plus stable et se reconnecte après une coupure ; `affine` recolle alors la suite sur la marge. La dernière carte entière reste sur l'appareil. Horaires : liste mondiale de la NOAA (2024).
- Au démarrage de l'écoute, la sensibilité de la clé est réglée sur les bulletins météo d'Orly, Roissy et Toussus (émis en continu) : la plus basse qui les reçoit au mieux, car la FM voisine sature la clé. Leur force, affichée, aide à placer l'antenne.
- « Écouter les pilotes » : `pilotes.js` (Worker) commande la clé RTL-SDR branchée sur l'ordinateur, par WebUSB : Chrome ou Edge, rien à installer (sous Windows, le pilote WinUSB de Zadig une seule fois). Pilote de la clé : `rtl.min.js`
  (@jtarrio/webrtlsdr 3.0.7, licence Apache 2.0). Même recherche que `AirScanner` (`mac/radio.py`) : garder les deux pareils, noms compris (`NOMS` et `AIR_KNOWN`). Seule celle-ci nettoie le son : `Porte` coupe le « pschht » quand le micro se ferme, `Net` (`moteur.js`) enlève le souffle, et `seuil` ne laisse passer que les voix nettes (28 dB) ou très nettes (34 dB). `surveille` enregistre les autres voix du morceau de 2 MHz pendant qu'on en écoute une, et la plus nette prend la suite. Le son peut donc être en retard sur la clé : `Pilotes` (`moteur.js`) note quand joue chaque phrase, pour afficher le bon nom et pour « Répète ». `Palmares` garde sur l'appareil les fréquences nettes et leurs heures. Safari et l'iPhone n'ont pas WebUSB : le bouton y ouvre toujours la page du Mac.
- `iss.js` + `satellite.min.js` (satellite.js 5.0.0, licence MIT) : passages visibles de la Station spatiale à Issy, et sa place dans « Regarde le ciel ». Orbite : `api.wheretheiss.at`.
- Éclairs : la carte de Blitzortung dans un cadre, chargée seulement quand on appuie sur le bouton.
- `secours.js` : sans Internet, passe tout seul sur la Radio du Mac (`http://<nom du Mac>.local:8090`). Le nom est écrit une fois en bas de l'onglet Radio et reste sur l'appareil.
- `guide.html` : le guide Kiwi écoute d'origine, décrit ci-dessous.

# Le guide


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
- Pour modifier les fréquences ou les récepteurs, tout est dans `guide.html`, dans les listes `ITEMS`, `RXS` et `SITES`.
- La section « Autour d'Issy » ouvre au choix le récepteur OpenWebRX VHF/UHF de F5NKP à Issy (port 8173) ou celui de F1UBL à Maurepas, et renvoie vers LiveATC pour les avions. Les fréquences sont dans la liste `VITEMS`, les récepteurs dans `VHFS`.

## Radio en un bouton (Mac mini, dossier `mac/`)

Une page à gros boutons qui écoute avec la clé RTL-SDR branchée sur le Mac mini : radios FM de Paris, ATIS d'Orly, relais d'Issy, et « Trouver quelqu'un » qui surveille 73 canaux radioamateurs à la fois (144,900 à 145,800 MHz ; un 2e bouton fait 430,000 à 430,800 MHz) et vérifie en silence que c'est une voix avant de la faire entendre (le journal note chaque voix et chaque parasite). Les boutons « ondes courtes » ouvrent un KiwiSDR en ligne, en LSB ou USB.

- Installation : `mac/installer.sh` (service `fr.roxy.radio`, port 8090, fichiers dans `~/radio`, icône « Radio » sur le bureau, journal `~/Library/Logs/radio.log`).
- Une seule application peut utiliser la clé. Pendant l'écoute, les relevés météo (rtl_433) attendent ; ils reprennent dès « Arrêter », 8 secondes après la fermeture de la page, ou au bout de 2 heures.
- Les boutons sont dans les listes `FM`, `AIR`, `HAM` et `RELAIS` en haut de `mac/radio.py`.
- « Écouter les pilotes » (`AirScanner`, `mac/radio.py`) : `rtl_tcp` saute par morceaux de 2 MHz de 118 à 137 MHz, règle seul la sensibilité, vérifie en silence que c'est une voix (AM),
  puis la fait entendre. Un bulletin en boucle est joué 20 secondes puis laissé de côté. Toucher une fréquence de la liste : y rester (`/rester/<kHz>`). Noms : `AIR_KNOWN`. Dans l'appli en ligne, le bouton ouvre cette page du Mac sur l'iPhone et Safari.
- Deux onglets, comme dans l'appli en ligne : Radio, et Météo (avions, thermomètres, records).
- Avions (onglet Météo) : `readsb` (Homebrew) décode les avions à 1090 MHz ; carte Leaflet / OpenStreetMap centrée sur Issy. Antenne : la petite noire, ou la métallique rentrée à 7 cm.
- Thermomètres (onglet Météo) : lit `~/rtl433/mesures.jsonl` (24 dernières heures), que `~/rtl433/releve.sh` remplit avec une sortie de plus : `-F "json:$HOME/rtl433/mesures.jsonl"`. Les noms des thermomètres sont dans `SENSORS` (`mac/radio.py`).
- La page marche aussi sur l'iPhone, sur le Wi-Fi de la maison. Elle n'a pas de mot de passe.

## Fichiers

- `guide.html` : le guide entier.
- `manifest.webmanifest`, `icon-*.png`, `apple-touch-icon.png` : nom et icône sur l'écran d'accueil.
- `sw.js` : garde l'app disponible hors connexion.

### Le décor et les ondes courtes (22/12)
- `mac/scene.js` : Paris en 3D autour de la tour Eiffel (three.js 0.160.1, `mac/three.min.js`, servi par le Mac). Le son écouté part de l'émetteur et soulève les immeubles
  (analyse du vrai son dans la page) ; les relais ont leur mât dans la bonne direction, les colonnes montrent la force de chaque canal pendant une recherche, les avions captés volent au-dessus.
  Jour, nuit, lune et saison calculés dans la page ; nuages, pluie et neige d'Open-Meteo pour le centre de Paris. « Décor animé : non » en bas de la page le coupe. Sans 3D, tout marche pareil.
- `mac/kiwi.py` : radioamateurs du monde par un récepteur public KiwiSDR, sans ouvrir sa page et sans la clé (la météo continue). `World` regarde la bande entière (cascade), règle le
  récepteur sur ce qui ressemble à une voix en bande latérale unique, vérifie en silence (`is_voice` : hauteur d'une voix humaine), puis fait entendre ; « Suivant » repart.
  Une seule place prise à la fois ; un récepteur complet ou qui coupe est laissé tranquille et on passe au suivant (`HOSTS`). Remplace les anciens liens `/ondes/…`.
- Fluidité : le décor n'est dessiné que là où on le voit, jamais plus de 1,9 million de points, et l'image s'affine ou s'allège toute seule selon l'appareil (`pace` dans `scene.js`).
- Avions : ils volent dans la scène 3D (plus de carte Leaflet) ; toucher un avion le suit ; drapeau d'après son adresse et compagnie d'après son vol (`mac/pays.js`) ; records gardés dans
  `~/radio/records.json` (deux mesures qui se ressemblent). « Voir un exemple » montre des avions inventés, sans la clé, et ne compte pas dans les records.
- Radio du monde : globe avec le récepteur (`mac/world.js`, Natural Earth). Le pays de celui qui parle n'est pas dans le signal : on l'obtient en tapant ou dictant le début de son indicatif (`Pays.indicatif`).

## Ce que disent les pilotes, écrit

- `voix/voix.js` (Worker) : reconnaissance de la voix sur l'ordinateur, avec transformers.js (4.3.2, Apache 2.0, chargé depuis jsDelivr ou unpkg, empreinte vérifiée) et ONNX Runtime (`voix/ort-wasm-*`, MIT). Aucun son n'est envoyé. Deux modèles, environ 540 Mo, viennent de Hugging Face une seule fois, à une version fixée : `onnx-community/whisper-small` (reconnaît la langue, écrit le français) et `Japb62/whisper-atc-small-onnx` (anglais des avions, d'après `jlvdoorn/whisper-small.en-atco2-asr`, Apache 2.0).
- `phrases.js` : les formules de la radio aéronautique remises en français simple, et l'avion retrouvé d'après l'indicatif parmi ceux d'airplanes.live (240 km). Si deux avions conviennent, rien n'est affiché.
- `sw.js` ajoute les en-têtes COOP et COEP dans Chrome et Edge sur ordinateur, pour que l'écriture utilise plusieurs cœurs. Le nettoyage des anciennes versions ne touche que les caches `kiwi-*` : les modèles restent.
- Mesuré sur de vrais enregistrements : environ 30 % de mots faux en anglais sur ATCO2 (qui a servi à entraîner le modèle), 55 % sur UWB-ATCC. Le français n'a été essayé qu'avec des voix de synthèse.

## Autour de toi (`capteurs.html`)

Les thermomètres, pneus, volets et télécommandes entendus par la clé branchée sur l'ordinateur (Edge ou Chrome, WebUSB), à 433 ou 868 MHz. S'installe comme une application à part (`capteurs.webmanifest`).

- `capteurs/capteurs.js` (Worker) : la clé et [rtl_433](https://github.com/merbanan/rtl_433) compilé pour le navigateur (GPL-2.0-or-later, voir `capteurs/README.md`). Essayé sur 137 vrais enregistrements : 124 lus.
- `capteurs/liste.js` : la liste, les noms, l'historique de deux jours et la comparaison des antennes, gardés sur l'appareil. Les numéros des pneus ne sont pas gardés.
- Le thermomètre marqué « C'est le mien » s'affiche dans l'onglet Météo de Kiwi écoute, sur le même ordinateur.
