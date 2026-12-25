#!/usr/bin/env python3
"""Radio en un bouton : page à gros boutons (Mac et iPhone) qui écoute avec la clé RTL-SDR.

rtl_sdr (déjà installé avec rtl_433) donne le signal brut, numpy le transforme en son,
la page le joue. Sans auditeur, la clé est rendue toute seule aux relevés météo.
"""
import json, math, os, queue, re, shutil, signal, socket, struct, subprocess, sys, tempfile, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
import numpy as np
import kiwi

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("RADIO_PORT", 8090))
FS = 1_200_000          # échantillons par seconde demandés à la clé
AUDIO = 48_000          # son envoyé à la page (mono, 16 bits)
BLOCK = FS // 20        # 50 ms
MAX_H = 2               # arrêt tout seul après 2 h (la météo attend pendant l'écoute)
NO_LISTENER = 8         # secondes sans auditeur avant de rendre la clé
GAINS = [0.9, 7.7, 14.4, 20.7, 28.0, 33.8, 40.2, 49.6]
GAIN_FILE = os.path.join(HERE, "gains.json")
REC_FILE = os.environ.get("RECORDS", os.path.join(HERE, "records.json"))    # records des avions captés

# ---------- Les boutons (à modifier ici) : id, nom, MHz, note ----------
FM = [
    ("inter", "France Inter", 87.8), ("info", "France Info", 105.5), ("culture", "France Culture", 93.5),
    ("musique", "France Musique", 91.7), ("fip", "FIP", 105.1), ("ici", "Ici Paris", 107.1),
    ("rtl", "RTL", 104.3), ("europe1", "Europe 1", 104.7), ("rmc", "RMC", 103.1),
    ("nova", "Nova", 101.5), ("tsf", "TSF Jazz", 89.9), ("classique", "Classique", 101.1),
    ("nostalgie", "Nostalgie", 90.4), ("rfm", "RFM", 103.9), ("skyrock", "Skyrock", 96.0),
    ("route", "Autoroute", 107.7),
]
# Canaux au pas de 8,33 kHz : 126,505 s'écoute sur 126,500 et 131,355 sur 131,350.
AIR = [("orlyfr", "Météo d'Orly en français", 126.5), ("orlyen", "Météo d'Orly en anglais", 131.35)]
# Les pilotes : la clé balaie 118 à 137 MHz (rtl_tcp) et s'arrête dès que ça parle. Noms affichés, en MHz :
PILOTES = [("chercheair", "Écouter les pilotes", "Balaie toute la bande des avions et s'arrête dès que ça parle")]
AIR_KNOWN = {118.7: "Tour d'Orly", 118.85: "Approche d'Orly", 123.875: "Approche d'Orly", 124.45: "Approche d'Orly", 127.75: "Départs d'Orly",
             118.05: "Approche de Paris (Seine)", 120.325: "Approche de Paris (Seine)", 134.3: "Approche de Paris (Seine)", 134.875: "Approche de Paris (Seine)",
             119.425: "Approche de Villacoublay", 128.95: "Tour de Villacoublay", 120.75: "Tour de Toussus-le-Noble", 121.5: "Fréquence de détresse",
             126.5: "Météo d'Orly", 131.35: "Météo d'Orly (anglais)", 127.475: "Météo de Toussus", 127.125: "Météo de Roissy (anglais)", 128.225: "Météo de Roissy"}
AIR_DATA = {131.45, 131.525, 131.55, 131.725, 131.825, 136.7, 136.725, 136.75, 136.775, 136.8, 136.825, 136.875, 136.9, 136.925, 136.95, 136.975}  # données, pas des voix
HAM = [
    ("cherche", "Trouver quelqu'un", "Surveille tous les canaux et s'arrête dès que ça parle"),
    ("chercheuhf", "Chercher sur l'autre bande", "Pareil, sur les relais UHF (430 MHz)"),
]
# Ondes courtes : un récepteur public en ligne (kiwi.py), donc sans la clé. id, nom, bandes en mètres, note
WORLD = [
    ("monde", "Chercher dans le monde", None, "Passe d'une bande à l'autre et s'arrête dès que ça parle"),
    ("monde80", "France, le soir", [80], "80 m · le soir et la nuit"),
    ("monde40", "France et Europe", [40], "40 m · le plus animé le jour"),
    ("monde20", "Monde entier", [20], "20 m · en journée"),
]
# Relais en service qui parlent en FM (liste du REF du 29/11/2026) : id, lieu, MHz, indicatif. Du plus proche au plus loin.
RELAIS = [
    ("issy", "Issy", 145.325, "F5ZSY · surtout 8 h et 20 h"),
    ("paris15", "Paris 15e", 145.3875, "F1ZPX"),
    ("paris16a", "Paris 16e", 145.7, "F1ZSY"),
    ("paris16b", "Paris 16e (2)", 145.7875, "F1ZTC"),
    ("montrouge", "Montrouge", 144.9, "F6ZAT"),
    ("puteaux", "Puteaux", 430.2375, "F1ZPQ"),
    ("asnieres", "Asnières", 145.25, "F1ZQC"),
    ("chatenay", "Châtenay-Malabry", 145.6375, "F1ZVL"),
    ("lilas", "Les Lilas", 430.1, "F1ZUS"),
    ("noisy", "Noisy-le-Sec", 145.3125, "F5ZIO"),
    ("mesnil", "Le Mesnil-le-Roi", 145.75, "F5ZEQ"),
]
# Autres noms affichés quand la recherche s'arrête dessus.
OTHERS = {145.5: "Canal d'appel", 145.8: "Station spatiale (ISS)", 144.95: "Relais de Charenton", 145.1: "Relais de Pontault-Combault",
          145.3625: "Relais de Meaux", 145.6875: "Relais de Rambouillet", 145.7375: "Relais de Linas", 145.7625: "Relais de Nangis",
          145.65: "Relais de St-Rémy-la-Vanne", 145.625: "Relais de Provins", 430.075: "Relais de Saint-Mard", 430.15: "Relais de Paris 15e",
          430.175: "Relais de Triel", 430.225: "Relais de Noisy-le-Grand", 430.325: "Relais d'Issy", 430.475: "Relais de Châtenay-Malabry",
          430.65: "Relais de St-Rémy-la-Vanne"}
KNOWN = {**OTHERS, **{f: "Relais de " + n if n[0] not in "IA" else "Relais d'" + n for _, n, f, _ in RELAIS}}
# Relais numériques (DMR, D-STAR, C4FM) : inaudibles en FM, la recherche les saute.
DIGITAL = {430.0375, 430.1375, 430.2, 430.25, 430.3625, 430.375, 430.425, 430.45, 430.4875, 430.5, 430.5375, 430.55, 430.575, 145.725}
SCANS = {   # centre (entre deux canaux), canaux au pas de 12,5 kHz
    "cherche": (145.35625, [round(144.9 + i * 0.0125, 4) for i in range(73)]),
    "chercheuhf": (430.35625, [round(430.0 + i * 0.0125, 4) for i in range(65)]),
}

PRESETS = {}
for i, n, f in FM:
    PRESETS[i] = {"id": i, "name": n, "mhz": f, "mode": "fm"}
for i, n, f in AIR:
    PRESETS[i] = {"id": i, "name": n, "mhz": f, "mode": "am"}
for i, n, note in HAM:
    PRESETS[i] = {"id": i, "name": n, "mhz": None, "mode": "scan", "note": note}
for i, n, note in PILOTES:
    PRESETS[i] = {"id": i, "name": n, "mhz": None, "mode": "air", "note": note}
for i, n, f, note in RELAIS:
    PRESETS[i] = {"id": i, "name": n, "mhz": f, "mode": "nfm", "note": note}

for i, n, b, note in WORLD:
    PRESETS[i] = {"id": i, "name": n, "mhz": None, "mode": "kiwi", "bands": b, "note": note}
PRESETS["avions"] = {"id": "avions", "name": "Avions", "mhz": 1090.0, "mode": "adsb"}
HOME = (48.82, 2.27)    # centre d'Issy : distances et directions des avions


# ---------- Traitement du signal ----------
def lowpass(cut, fs, taps):
    n = np.arange(taps) - (taps - 1) / 2
    h = np.sinc(2 * cut / fs * n) * np.hamming(taps)
    return (h / h.sum()).astype(np.float32)


class Fir:
    """Filtre + décimation, avec mémoire d'un bloc à l'autre."""
    def __init__(self, h, dec=1):
        self.h, self.dec, self.tail = h[::-1].copy(), dec, None

    def __call__(self, x):
        if self.tail is None:
            self.tail = np.zeros(len(self.h) - 1, x.dtype)
        x = np.concatenate([self.tail, x])
        self.tail = x[len(x) - len(self.h) + 1:]
        return np.lib.stride_tricks.sliding_window_view(x, len(self.h))[::self.dec] @ self.h


class Mixer:
    def __init__(self, shift, fs=FS):
        self.w, self.n = shift / fs, 0

    def __call__(self, x):
        t = (np.arange(len(x)) + self.n) * self.w
        self.n += len(x)
        return x * np.exp(-2j * np.pi * (t % 1)).astype(np.complex64)


class Discri:
    def __init__(self):
        self.last = np.complex64(1)

    def __call__(self, x):
        p = np.concatenate([[self.last], x]).astype(np.complex64)
        self.last = x[-1]
        return np.angle(p[1:] * np.conj(p[:-1])).astype(np.float32)


class Wide:
    """Radio FM."""
    def __init__(self, shift):
        self.mix, self.f1 = Mixer(shift), Fir(lowpass(100e3, FS, 65), FS // 240_000)
        self.d, self.f2 = Discri(), Fir(lowpass(15e3, 240e3, 129), 5)
        a = np.exp(-1 / (AUDIO * 50e-6))                     # désaccentuation 50 µs (Europe)
        self.de = Fir(((1 - a) * a ** np.arange(24)).astype(np.float32))
        self.gain = 240e3 / (2 * np.pi * 75e3) * 0.7

    def __call__(self, x):
        return self.de(self.f2(self.d(self.f1(self.mix(x))))) * self.gain


class Narrow:
    """Radioamateurs (FM étroite) ou avions (AM)."""
    def __init__(self, shift, am=False, fs=FS):
        self.am = am
        self.mix, self.f1 = Mixer(shift, fs), Fir(lowpass(18e3, fs, 301), fs // AUDIO)
        self.f2, self.d = Fir(lowpass(4.5e3 if am else 7e3, AUDIO, 129)), Discri()
        band = lowpass(3400, AUDIO, 401) - lowpass(280, AUDIO, 401)   # voix seule, sans la tonalité grave des relais
        self.voice, self.lev = Fir(band), 0.05
        self.hiss = Fir(lowpass(7e3, AUDIO, 129) - lowpass(4.2e3, AUDIO, 129))   # au-dessus de la voix
        self.dev, self.noise = 0.0, 1.0

    def __call__(self, x):
        z = self.f2(self.f1(self.mix(x)))
        if self.am:
            e = np.abs(z)
            self.lev = 0.9 * self.lev + 0.1 * float(e.mean()) if self.lev else float(e.mean())
            return self.voice((e / max(self.lev, 1e-6)).astype(np.float32)) * 0.6
        r = self.d(z) * (AUDIO / (2 * np.pi * 3500))
        a = self.voice(r)
        self.dev, self.noise = float(a.std()), float(self.hiss(r).std())
        return a * 0.6


NFFT = 6000                                                  # cases de 200 Hz


def psd(x):
    seg = x[:len(x) // NFFT * NFFT].reshape(-1, NFFT) * np.hanning(NFFT).astype(np.float32)
    return np.fft.fftshift((np.abs(np.fft.fft(seg, axis=1)) ** 2).mean(0))


def snr(p, offset):
    """dB au-dessus du souffle, pour un canal à `offset` Hz du centre."""
    c = NFFT // 2 + int(round(offset / 200))
    return 10 * np.log10(p[c - 25:c + 26].mean() / np.median(p))


QUIET = 0.38         # souffle au-dessus de la voix : 0,55 à 0,65 sans personne, bien moins dès qu'on émet
FAINT = 0.48         # le relais d'Issy arrive faiblement (mesuré : 0,43 à 0,45) : plus tolérant pour les relais proches
FAINT_CH = {f for _, _, f, _ in RELAIS}


def carrier(noise, dev, lim):
    """Une vraie émission, même faible ? (un parasite fait du bruit partout, dans la voix comme au-dessus)"""
    return noise < 0.30 or (noise < lim and dev < 0.45)


class Squelched:
    """Un canal fixe, muet quand personne ne parle."""
    OPEN, HOLD = 7.0, 4.5

    def __init__(self, off):
        self.off, self.dem, self.open, self.last, self.mem = off, Narrow(off), False, 0, []

    def __call__(self, x, now):
        s, y = snr(psd(x), self.off), self.dem(x)
        self.mem = self.mem[-3:] + [(self.dem.noise, self.dem.dev, s)]        # moyenne sur 0,2 s
        noise, dev, s = np.mean(self.mem, axis=0)
        if s > (self.HOLD if self.open else 5.5) and carrier(noise, dev, FAINT * (1.08 if self.open else 1)):
            self.open, self.last = True, now
        elif now - self.last > 0.25:
            self.open = False
        return y if self.open else y * 0


class Candidate:
    """Un canal où il y a quelque chose : on l'écoute en silence avant de le faire entendre."""
    def __init__(self, f, center, now):
        self.f, self.t0, self.last = f, now, now
        self.dem, self.sound, self.devs, self.noises = Narrow((f - center) * 1e6), [], [], []

    def verdict(self, now):
        """"voix", "bruit" ou None (pas encore sûr)."""
        devs = self.devs[2:]                                 # sans le démarrage du filtre
        n = len(devs)
        if n < 5:                                            # 0,35 s
            return None
        noise, d = float(np.median(self.noises[-10:])), np.array(devs[-24:])
        faint = self.f in FAINT_CH
        if not carrier(noise, float(np.median(d)), FAINT - 0.02 if faint else QUIET):
            return "bruit"
        if faint and n >= 10:                                # fréquence d'un relais proche : c'est lui
            return "voix"
        # Une voix monte et descend sans arrêt ; une porteuse ou du numérique reste au même niveau.
        if n >= 10 and np.percentile(d, 90) > max(0.06, 0.7 * noise) and np.percentile(d, 90) > 1.65 * np.percentile(d, 15):
            return "voix"
        return "bruit" if n >= 24 else None                  # 1,2 s sans voix


class Scanner:
    """Regarde tous les canaux à la fois, vérifie jusqu'à 6 candidats ensemble, ne joue que les voix."""
    HANG = 3.0           # on reste un peu : la réponse arrive souvent sur le même canal
    TESTS = 6
    SKIP = 600           # bouton « Suivant »

    def __init__(self, center, channels):
        self.center, self.channels = center, [f for f in channels if f not in DIGITAL]
        self.cur, self.cands, self.open = None, {}, False
        self.skip, self.fails, self.checked, self.lv = {}, {}, 0, {}

    @property
    def ch(self):
        return self.cur.f if self.cur else None

    def next(self, now):
        c = self.cur
        if c:
            self.skip[c.f] = now + self.SKIP
        self.cur, self.open = None, False

    def reject(self, c, now, why):
        """Un parasite qui revient est ignoré de plus en plus longtemps (4 s, 8 s… 10 min)."""
        n = self.fails[c.f] = self.fails.get(c.f, 0) + 1
        self.skip[c.f] = now + min(600, 2 * 2 ** min(n, 9))
        self.checked += 1
        if n in (1, 5):
            print("%s %.4f %s souffle=%.2f voix=%.3f" % (time.strftime("%H:%M:%S"), c.f, why, np.median(c.noises), np.median(c.devs)), flush=True)

    def __call__(self, x, now):
        p = psd(x)
        lv = self.lv = {f: snr(p, (f - self.center) * 1e6) for f in self.channels}
        silence = np.zeros(AUDIO // 20, np.float32)
        if self.cur:
            c = self.cur
            y = c.dem(x)
            c.devs.append(c.dem.dev)
            c.noises.append(c.dem.noise)
            del c.devs[:-80], c.noises[:-80]
            if lv[c.f] > Squelched.HOLD and carrier(np.mean(c.noises[-4:]), np.mean(c.devs[-4:]), 0.52):
                self.open, c.last = True, now
            elif now - c.last > 0.25:
                self.open = False
            if now - c.last > self.HANG:
                self.cur = None
            elif self.open and c.f not in FAINT_CH and len(c.devs) == 80 and now - c.t0 > 5 and \
                    np.percentile(c.devs, 90) < 1.4 * np.percentile(c.devs, 15):     # 4 s sans voix
                self.reject(c, now, "plus de voix")
                self.cur, self.open = None, False
            return y if self.open else silence
        # Les plus forts d'abord ; le voisin d'un canal fort n'est que son débordement.
        for f in sorted(lv, key=lv.get, reverse=True):
            if len(self.cands) >= self.TESTS or lv[f] < 5.5:
                break
            if f not in self.cands and self.skip.get(f, 0) < now and \
                    not any(abs(g - f) < 0.013 and lv[g] > lv[f] for g in lv if g != f):
                self.cands[f] = Candidate(f, self.center, now)
        found = None
        for f, c in list(self.cands.items()):
            y = c.dem(x)
            if lv[f] < Squelched.HOLD:
                if now - c.last > 0.3:
                    del self.cands[f]
                continue
            c.last = now
            c.sound.append(y)
            c.devs.append(c.dem.dev)
            c.noises.append(c.dem.noise)
            v = c.verdict(now)
            if v == "bruit":
                self.reject(c, now, "bruit")
                del self.cands[f]
            elif v == "voix" and (not found or lv[f] > lv[found.f]):
                found = c
        if found:
            self.cur, self.cands, self.open, found.t0 = found, {}, True, now
            self.fails.pop(found.f, None)
            print("%s %.4f VOIX souffle=%.2f voix=%.3f" % (time.strftime("%H:%M:%S"), found.f, np.median(found.noises), np.median(found.devs)), flush=True)
            return np.concatenate(found.sound)               # rien n'est perdu du début de la phrase
        return silence


# ---------- Les pilotes (118 à 137 MHz, en AM) ----------
AIR_FS = 2_400_000
AIR_BLOCK = AIR_FS // 20                                     # 50 ms
AIR_N = 4096                                                 # cases de 586 Hz
AIR_CENTERS = [round(119.0125 + 2 * i, 4) for i in range(9)] + [136.0125]     # le parasite du centre tombe entre deux canaux


def air_spectrum(x):
    """Spectre en dB et souffle local (qui suit les bosses larges de la FM qui déborde)."""
    seg = x[:len(x) // AIR_N * AIR_N].reshape(-1, AIR_N) * np.hanning(AIR_N).astype(np.float32)
    p = 10 * np.log10(np.fft.fftshift((np.abs(np.fft.fft(seg, axis=1)) ** 2).mean(0)) + 1e-9)
    med = np.median(p.reshape(-1, 64), axis=1)
    return p, np.interp(np.arange(AIR_N), np.arange(32, AIR_N, 64), med)


def air_peaks(x, center, least=14.0):
    """Porteuses étroites (une voix d'avion a toujours un trait fin au milieu) : {MHz: dB}."""
    p, fl = air_spectrum(x)
    d, hz, out = p - fl, AIR_FS / AIR_N, {}
    for k in np.argsort(d)[::-1][:60]:
        off = (k - AIR_N // 2) * hz
        if d[k] < least:
            break
        if abs(off) > 1.06e6 or abs(off) < 2000:
            continue
        side = max(p[k - 24:k - 13].mean(), p[k + 14:k + 25].mean())
        f = round(round((center + off / 1e6) * 120) / 120, 3)                 # canaux au pas de 8,33 kHz
        if p[k] - side > 9 and 118 <= f < 137 and not any(abs(f - g) < 0.02 for g in out):
            out[f] = float(d[k])
    return out


class AirCandidate:
    """Écouté en silence : une voix monte et descend, un parasite ou un souffle reste au même niveau."""
    def __init__(self, f, center, now):
        self.f, self.off, self.last, self.t0 = f, (f - center) * 1e6, now, now
        self.dem, self.sound, self.mods = Narrow(self.off, True, AIR_FS), [], []
        self.dem.lev = 0

    def level(self, p, fl):
        k = AIR_N // 2 + int(round(self.off * AIR_N / AIR_FS))
        return float((p - fl)[k - 7:k + 8].max())

    def feed(self, x):
        y = self.dem(x)
        self.mods.append(float(y.std()))
        return y

    def voice(self):
        m = np.array(self.mods[2:])                          # sans le démarrage du filtre
        return len(m) >= 8 and np.percentile(m, 90) > 0.05 and np.percentile(m, 90) > 1.6 * np.percentile(m, 15)


class AirScanner:
    """Saute de morceau en morceau (2 MHz à la fois) ; `tune` dit à la clé où aller."""
    HANG, LOOP, DROP, LOOK = 4.0, 20.0, 2, 2                 # attente de la réponse, bulletin en boucle, blocs jetés après un saut, blocs regardés

    def __init__(self):
        self.i, self.hop, self.center, self.tune = 0, 0, AIR_CENTERS[0], AIR_CENTERS[0]
        self.drop, self.buf, self.cands, self.cur, self.open = self.DROP, [], {}, None, False
        self.skip, self.fails, self.checked, self.sweeps = {}, {}, 0, 0
        self.asked = None                                    # demande de la page, prise en compte entre deux blocs
        self.heard, self.lock, self.talk, self.bars = {}, None, 0, [0] * len(AIR_CENTERS)

    def next(self, now):
        if self.cur:
            self.skip[self.cur.f] = now + 120
        self.lock, self.cur, self.open = None, None, False

    def stay(self, f):
        """Rester sur une fréquence touchée dans la liste (None : reprendre la recherche)."""
        self.lock, self.cur, self.cands, self.open = f, None, {}, False
        self._go(min(AIR_CENTERS, key=lambda c: abs(c - f)) if f else AIR_CENTERS[self.i])

    def _go(self, c):
        self.center = self.tune = c
        self.drop, self.buf = self.DROP, []

    def _hop(self):
        """Le tour complet, et un saut sur trois vers les morceaux où l'on a déjà entendu parler."""
        self.hop += 1
        hot = sorted({min(range(len(AIR_CENTERS)), key=lambda i: abs(AIR_CENTERS[i] - f)) for f, h in self.heard.items() if not h["loop"]})
        if hot and self.hop % 3 == 0:
            return self._go(AIR_CENTERS[hot[self.hop // 3 % len(hot)]])
        self.i = (self.i + 1) % len(AIR_CENTERS)
        self.sweeps += self.i == 0
        self._go(AIR_CENTERS[self.i])

    def _take(self, c, now):
        self.cur, self.cands, self.open, c.last, self.talk = c, {}, True, now, now
        h = self.heard.setdefault(c.f, {"n": 0, "at": now, "loop": False})
        h["n"] += 1
        h["at"] = now
        self.fails.pop(c.f, None)

    def list(self, now):
        L = sorted(self.heard.items(), key=lambda k: (k[1]["loop"], -k[1]["n"], -k[1]["at"]))[:12]
        return [{"mhz": f, "name": AIR_KNOWN.get(f), "n": h["n"], "ago": int(now - h["at"]), "loop": h["loop"]} for f, h in L]

    def __call__(self, x, now):
        silence = np.zeros(AUDIO // 20, np.float32)
        if self.asked is not None:
            a, self.asked = self.asked, None
            if a < 0:
                self.next(now)
                self._hop()
            else:
                self.stay(round(a, 3) or None)
        if self.drop:
            self.drop -= 1
            return silence
        if self.lock and not self.cur:
            self.cur = AirCandidate(self.lock, self.center, now)
        if self.cur:
            return self._listen(x, now, silence)
        if self.cands:
            return self._check(x, now, silence)
        self.buf.append(x)
        if len(self.buf) < self.LOOK:
            return silence
        pk = air_peaks(np.concatenate(self.buf), self.center)
        self.bars[AIR_CENTERS.index(self.center)] = round(max(pk.values(), default=0))
        for f in list(pk)[:6]:
            if f not in AIR_DATA and self.skip.get(f, 0) < now:
                self.cands[f] = AirCandidate(f, self.center, now)
        if self.cands:
            for b in self.buf:                               # rien n'est perdu du début de la phrase
                self._feed(b, now)
            self.buf = []
        else:
            self._hop()
        return silence

    def _feed(self, x, now):
        p, fl = air_spectrum(x)
        for f, c in list(self.cands.items()):
            c.sound.append(c.feed(x))
            if c.level(p, fl) > 10:
                c.last = now
            elif now - c.last > 0.3:
                del self.cands[f]

    def _check(self, x, now, silence):
        self._feed(x, now)
        for f, c in list(self.cands.items()):
            if c.voice():
                self._take(c, now)
                return np.concatenate(c.sound)
            if len(c.mods) > 34:                             # 1,7 s sans voix : ignoré de plus en plus longtemps
                n = self.fails[f] = self.fails.get(f, 0) + 1
                self.skip[f] = now + min(600, 10 * 2 ** n)
                self.checked += 1
                del self.cands[f]
        if not self.cands:
            self._hop()
        return silence

    def _listen(self, x, now, silence):
        c = self.cur
        y = c.feed(x)
        del c.mods[:-80]
        if c.level(*air_spectrum(x)) > (8 if self.open else 11):
            if not self.open:
                self.talk = now
                if self.lock and c.f in self.heard and now - self.heard[c.f]["at"] > self.HANG:
                    self.heard[c.f]["n"] += 1
            self.open, c.last = True, now
            if c.f in self.heard:
                self.heard[c.f]["at"] = now
        elif now - c.last > 0.2:
            self.open = False
        if self.lock:
            return y if self.open else silence
        if self.open and now - self.talk > self.LOOP:        # un pilote ne parle jamais aussi longtemps : bulletin en boucle
            self.heard[c.f]["loop"] = True
            self.skip[c.f] = now + 1800
            self.cur, self.open = None, False
            self._hop()
        elif now - c.last > self.HANG:
            self.cur = None
            self._hop()
        return y if self.open else silence


# ---------- La clé ----------
def tool(name):
    for p in (os.environ.get(name.upper()), shutil.which(name), "/opt/homebrew/bin/" + name, "/usr/local/bin/" + name):
        if p and os.path.exists(p):
            return p
    return None


def running(name):
    return subprocess.run(["pgrep", "-ix", name], capture_output=True).returncode == 0


class RadioError(Exception):
    pass


class Radio:
    def __init__(self):
        self.lock, self.clients, self.clock = threading.Lock(), set(), threading.Lock()
        self.cur, self.err, self.level, self.eng, self.weak = None, "", 0.0, None, False
        self.planes_file, self.seen_before = None, {}
        try:
            self.records = json.load(open(REC_FILE))
        except (OSError, ValueError):
            self.records = {}
        self.stop_ev, self.thread, self.empty_since = None, None, time.time()
        try:
            self.gains = json.load(open(GAIN_FILE))
        except (OSError, ValueError):
            self.gains = {}
        threading.Thread(target=self._watch, daemon=True).start()

    def _watch(self):
        while True:
            time.sleep(1)
            with self.clock:
                if self.clients:
                    self.empty_since = time.time()
            if self.cur and time.time() - self.empty_since > NO_LISTENER:
                self.stop()

    def play(self, pid):
        with self.lock:
            self._stop()
            self.err, self.cur, self.empty_since = "", PRESETS[pid], time.time()
            self.stop_ev = threading.Event()
            self.thread = threading.Thread(target=self._run, args=(self.cur, self.stop_ev), daemon=True)
            self.thread.start()

    def stop(self, err=""):
        with self.lock:
            self._stop()
            self.err = err

    def _stop(self):
        if self.thread:
            self.stop_ev.set()
            self.thread.join(9)
        self.thread, self.cur, self.eng, self.level = None, None, None, 0.0

    def next(self):
        e = self.eng
        if isinstance(e, AirScanner):
            e.asked = -1
        elif isinstance(e, (Scanner, kiwi.World)):
            e.next(time.time())

    def busy(self):
        """La clé est-elle prise ? (les ondes courtes n'en ont pas besoin)"""
        c = self.cur
        return bool(c and c["mode"] != "kiwi")

    def state(self):
        c, e = self.cur, self.eng
        s = {"id": c and c["id"], "name": c and c["name"], "mhz": c and c["mhz"], "err": self.err,
             "level": round(self.level, 3), "ready": e is not None, "open": True, "weak": self.weak}
        if isinstance(e, Scanner):
            ch = e.ch
            s.update(mhz=ch, testing=len(e.cands), checked=e.checked, open=bool(ch and e.open), found=KNOWN.get(ch, "Radioamateur") if ch else None,
                     bars=[round(float(v)) for v in e.lv.values()])       # force de chaque canal, pour le décor
        elif isinstance(e, AirScanner):
            c = e.cur
            s.update(mhz=c and c.f, testing=len(e.cands), checked=e.checked, open=bool(c and e.open), lock=e.lock, sweeps=e.sweeps, bars=e.bars,
                     found=(AIR_KNOWN.get(c.f) or "Pilote ou contrôleur") if c else None, heard=e.list(time.time()), at=e.center)
        elif isinstance(e, Squelched):
            s["open"] = e.open
        elif isinstance(e, kiwi.World):
            f = e.cur
            s.update(mhz=f and f / 1000, testing=e.testing, checked=e.checked, open=bool(e.open), where=e.where, at=e.at, bars=e.bars, ready=e.k is not None,
                     band=kiwi.BANDS[e.band][0], found="Radioamateurs" if f else None)
        return s

    def _open(self, center, gain):
        exe = tool("rtl_sdr")
        if not exe:
            raise RadioError("Il manque le programme de la clé (rtl_sdr).")
        for _ in range(4):
            self._take_key()
            p = subprocess.Popen([exe, "-f", str(int(round(center * 1e6))), "-s", str(FS), "-g", str(gain),
                                  "-b", "65536", "-"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            first = p.stdout.read(BLOCK * 2)
            if len(first) == BLOCK * 2:
                return p
            self._close(p)
            time.sleep(0.7)
        raise RadioError("La clé radio ne répond pas. Débranche-la et rebranche-la, puis réessaie.")

    @staticmethod
    def _take_key():
        if running("SDR++") or running("sdrpp"):
            raise RadioError("SDR++ utilise la clé. Ferme-le, puis remets « Clé radio » sur Météo dans Home Assistant.")
        if running("rtl_433"):                               # relevé météo en cours : il recommencera dans 5 minutes
            subprocess.run(["pkill", "-x", "rtl_433"], capture_output=True)
            time.sleep(0.6)

    def _planes(self, stop):
        """Les avions : readsb décode leurs positions (1090 MHz) et les écrit dans un dossier temporaire."""
        exe = tool("readsb")
        if not exe:
            raise RadioError("Il manque le programme des avions (readsb).")
        start = time.time()
        with tempfile.TemporaryDirectory(prefix="avions") as d:
            for _ in range(4):
                self._take_key()
                p = subprocess.Popen([exe, "--device-type", "rtlsdr", "--quiet", "--write-json", d, "--lat", str(HOME[0]), "--lon", str(HOME[1])],
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                try:
                    if stop.wait(2.5):
                        return
                    while p.poll() is None:
                        self.planes_file, self.eng = os.path.join(d, "aircraft.json"), "adsb"
                        if stop.wait(1):
                            return
                        if time.time() - start > MAX_H * 3600:
                            raise RadioError("Arrêt automatique après %d heures : la météo reprend la clé." % MAX_H)
                finally:
                    self.planes_file = None
                    p.terminate()
                    try:
                        p.wait(4)
                    except subprocess.TimeoutExpired:
                        p.kill()
                        p.wait()
                self.eng = None
        raise RadioError("La clé radio ne répond pas. Débranche-la et rebranche-la, puis réessaie.")

    def planes(self):
        """Avions entendus depuis moins d'une minute, du plus proche au plus loin."""
        if self.cur and self.cur["mode"] == "adsb":
            self.empty_since = time.time()                   # la page regarde les avions : on garde la clé
        try:
            d = json.load(open(self.planes_file))
        except (OSError, ValueError, TypeError):
            return {"planes": [], "messages": 0, "records": self.records}
        out, late = [], time.time() - d.get("now", 0)
        for a in d.get("aircraft", []):
            if a.get("seen", 99) + late > 60:
                continue
            alt = a.get("alt_baro")
            o = {"hex": a.get("hex"), "flight": (a.get("flight") or "").strip(), "ground": alt == "ground",
                 "alt": round(alt * 0.3048) if isinstance(alt, (int, float)) else None,
                 "kmh": round(a["gs"] * 1.852) if "gs" in a else None, "track": a.get("track"),
                 "climb": a.get("baro_rate", a.get("geom_rate"))}
            if "lat" in a and "lon" in a:
                y = (a["lat"] - HOME[0]) * 111.2
                x = (a["lon"] - HOME[1]) * 111.2 * math.cos(math.radians(HOME[0]))
                o.update(lat=a["lat"], lon=a["lon"], km=round(math.hypot(x, y), 1), dir=round(math.degrees(math.atan2(x, y)) % 360))
            out.append(o)
        out.sort(key=lambda o: o.get("km", 9999))
        self._record(out)
        return {"planes": out, "messages": d.get("messages", 0), "records": self.records}

    def _record(self, planes):
        """Le plus proche, le plus haut, le plus rapide. Une mesure isolée peut être fausse : il en faut deux qui se ressemblent."""
        new, old = {p["hex"]: p for p in planes}, self.seen_before
        self.seen_before, changed = new, False
        for h, p in new.items():
            q = old.get(h)
            if not q or p["ground"]:
                continue
            for key, best, near, ok in (("km", min, 3, lambda v: v >= 0), ("alt", max, 500, lambda v: 0 < v < 16000), ("kmh", max, 60, lambda v: 0 < v < 1300)):
                a, b = p.get(key), q.get(key)
                if a is None or b is None or abs(a - b) > near or not ok(a) or key == "km" and p["alt"] is None:
                    continue
                v, r = max(a, b) if best is min else min(a, b), self.records.get(key)
                if r is None or best(v, r["v"]) == v and v != r["v"]:
                    self.records[key], changed = {"v": v, "flight": p["flight"], "hex": h, "at": int(time.time())}, True
        if changed:
            try:
                json.dump(self.records, open(REC_FILE, "w"))
            except OSError:
                pass

    @staticmethod
    def _close(p):
        p.terminate()
        try:
            p.wait(1.5)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()
        p.stdout.close()

    def _world(self, c, stop):
        """Ondes courtes : le son vient d'un récepteur en ligne, la clé reste à la météo."""
        h = time.localtime().tm_hour
        e = self.eng = kiwi.World(c["bands"] or sorted(kiwi.BANDS, key=lambda b: not kiwi.good(b, h)), stop)
        up, start, vol = kiwi.Up(Fir(lowpass(4200, AUDIO, 63))), time.time(), [0.1]

        def emit(y, rate):
            y = up(y, rate)
            r = float(np.sqrt(np.mean(y ** 2))) if len(y) else 0
            vol[0] = max(0.02, 0.97 * vol[0] + 0.03 * r)     # même volume que le reste
            y = np.clip(y * min(6, 0.13 / vol[0]), -1, 1)
            self.level = min(1.0, r / vol[0] * 0.13)
            self._send((y * 32767).astype("<i2").tobytes())
            if time.time() - start > MAX_H * 3600:
                raise RadioError("Arrêt automatique après %d heures." % MAX_H)
        try:
            e.run(emit)
        except kiwi.KiwiError as x:
            raise RadioError(str(x))

    def _air(self, stop):
        """rtl_tcp change de fréquence sans redémarrer la clé : toute la bande en 2 à 3 secondes."""
        exe = tool("rtl_tcp")
        if not exe:
            raise RadioError("Il manque le programme de la clé (rtl_tcp).")
        p = k = None
        try:
            for _ in range(4):
                self._take_key()
                with socket.socket() as t:
                    t.bind(("127.0.0.1", 0))
                    port = t.getsockname()[1]
                p = subprocess.Popen([exe, "-a", "127.0.0.1", "-p", str(port), "-f", str(int(AIR_CENTERS[0] * 1e6)), "-s", str(AIR_FS), "-g", "20"],
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                end = time.time() + 6
                while k is None and p.poll() is None and time.time() < end and not stop.wait(0.2):
                    try:
                        k = socket.create_connection(("127.0.0.1", port), 1)
                    except OSError:
                        pass
                if k or stop.is_set():
                    break
                self._end(p)
                time.sleep(0.7)
            if stop.is_set():
                return
            if not k:
                raise RadioError("La clé radio ne répond pas. Débranche-la et rebranche-la, puis réessaie.")
            k.settimeout(4)
            f = k.makefile("rb", AIR_BLOCK * 2)

            def read(n):
                raw = f.read(n)
                if len(raw) < n:
                    raise RadioError("La clé radio s'est arrêtée. Vérifie qu'elle est bien branchée.")
                return raw

            def block():
                x = np.frombuffer(read(AIR_BLOCK * 2), np.uint8).astype(np.float32).reshape(-1, 2) / 127.5 - 1
                x = (x[:, 0] + 1j * x[:, 1]).astype(np.complex64)
                return x - x.mean()

            def order(cmd, v):
                k.sendall(struct.pack(">BI", cmd, int(v)))
            if read(12)[:4] != b"RTL0":
                raise RadioError("La clé radio répond bizarrement. Débranche-la et rebranche-la, puis réessaie.")
            order(3, 1)                                      # sensibilité réglée à la main
            best = None
            for g in GAINS[1:]:                              # la meilleure : celle qui monte plus que le souffle (sinon la FM déborde)
                order(4, round(g * 10))
                q, clip = [], 0
                for c in (AIR_CENTERS[0], AIR_CENTERS[2], AIR_CENTERS[4]):
                    order(1, c * 1e6)
                    for _ in range(3):
                        x = block()
                    if stop.is_set():
                        return
                    clip = max(clip, float(np.mean(np.abs(x.real) > 0.97)))
                    q.append(g - float(np.mean(air_spectrum(x)[1])))
                if clip > 0.003:
                    break
                if best is None or np.mean(q) > best[0] + 1:
                    best = (float(np.mean(q)), g)
            g = best[1] if best else GAINS[0]
            order(4, round(g * 10))
            print("pilotes : sensibilité %.1f dB" % g, flush=True)
            e, start = AirScanner(), time.time()
            e.gain, self.weak, self.eng = g, False, e
            while not stop.is_set():
                if e.tune:
                    t, e.tune = e.tune, None
                    order(1, round(t * 1e6))
                y = e(block(), time.time())
                self.level = float(np.sqrt(np.mean(y ** 2)))
                self._send((np.clip(y, -1, 1) * 32767).astype("<i2").tobytes())
                if time.time() - start > MAX_H * 3600:
                    raise RadioError("Arrêt automatique après %d heures : la météo reprend la clé." % MAX_H)
        except OSError:
            raise RadioError("La clé radio s'est arrêtée. Vérifie qu'elle est bien branchée.")
        finally:
            if k:
                k.close()
            if p:
                self._end(p)

    @staticmethod
    def _end(p):
        p.terminate()
        try:
            p.wait(2)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()

    def stay(self, khz):
        e = self.eng
        if isinstance(e, AirScanner):
            e.asked = khz / 1000 if khz else 0

    def _run(self, c, stop):
        p = None
        try:
            if c["mode"] == "air":
                return self._air(stop)
            if c["mode"] == "adsb":
                return self._planes(stop)
            if c["mode"] == "kiwi":
                return self._world(c, stop)
            off = 0 if c["mode"] == "scan" else 200e3        # à côté du centre, où la clé a un parasite
            center = SCANS[c["id"]][0] if c["mode"] == "scan" else c["mhz"] - 0.2
            key = c["mode"]
            band = key + ("70" if c["mhz"] and c["mhz"] > 400 or c["id"] == "chercheuhf" else "")   # sensibilité retenue par bande
            gi = min(max(int(self.gains.get(band, 2 if key == "fm" else 5)), 0), len(GAINS) - 1)
            tried = set()
            while not stop.is_set():                         # réglage de la sensibilité, puis on garde
                p = self._open(center, GAINS[gi])
                raw = p.stdout.read(BLOCK * 2 * 3)
                b = np.frombuffer(raw[-BLOCK * 2:], np.uint8)
                tried.add(gi)
                clip, rms = float(np.mean((b < 2) | (b > 253))), float(b.std())
                want = gi - 1 if clip > 0.003 else gi + 1 if rms < 6 else gi
                if want in tried or not 0 <= want < len(GAINS):
                    break
                self._close(p)
                p, gi = None, want
            if stop.is_set():
                return
            if self.gains.get(band) != gi:
                self.gains[band] = gi
                try:
                    json.dump(self.gains, open(GAIN_FILE, "w"))
                except OSError:
                    pass
            eng = {"fm": Wide, "am": lambda o: Narrow(o, True), "nfm": Squelched}[key](off) if key != "scan" else Scanner(*SCANS[c["id"]])
            timed, start = key in ("nfm", "scan"), time.time()
            self.eng, self.weak, seen = eng, False, None
            while not stop.is_set():
                raw = p.stdout.read(BLOCK * 2)
                if len(raw) < BLOCK * 2:
                    raise RadioError("La clé radio s'est arrêtée. Vérifie qu'elle est bien branchée.")
                x = np.frombuffer(raw, np.uint8).astype(np.float32).reshape(-1, 2) / 127.5 - 1
                x = (x[:, 0] + 1j * x[:, 1]).astype(np.complex64)
                x -= x.mean()
                y = eng(x, time.time()) if timed else eng(x)
                if key == "am":                              # au moins un peu au-dessus du souffle ?
                    v = snr(psd(x), off)
                    seen = v if seen is None else 0.95 * seen + 0.05 * v
                    self.weak = bool(seen < 6)
                self.level = float(np.sqrt(np.mean(y ** 2)))
                self._send((np.clip(y, -1, 1) * 32767).astype("<i2").tobytes())
                if time.time() - start > MAX_H * 3600:
                    raise RadioError("Arrêt automatique après %d heures : la météo reprend la clé." % MAX_H)
        except Exception as e:
            if not stop.is_set():
                self.err = str(e) if isinstance(e, RadioError) else "Petit souci : %s" % e
                print("erreur :", repr(e), file=sys.stderr, flush=True)
        finally:
            if p:
                self._close(p)
            if not stop.is_set():
                self.cur, self.eng, self.level = None, None, 0.0

    def _send(self, data):
        with self.clock:
            for q in self.clients:
                if q.full():
                    try:
                        q.get_nowait()
                    except queue.Empty:
                        pass
                q.put_nowait(data)


RADIO = Radio()


def lan_name():
    try:
        n = subprocess.run(["scutil", "--get", "LocalHostName"], capture_output=True, text=True).stdout.strip()
    except OSError:
        n = ""
    return "http://%s.local:%d" % (n, PORT) if n else ""


LAN = lan_name()

# ---------- Météo : les relevés de rtl_433 (une mesure JSON par ligne, écrites par ~/rtl433/releve.sh) ----------
METEO_FILE = os.environ.get("METEO_FILE", os.path.expanduser("~/rtl433/mesures.jsonl"))
SENSORS = {"Rubicson-Temperature/86": "Dehors", "Prologue-TH/90": "Endroit abrité", "Nexus-T/148": "Autre thermomètre tout proche"}


def meteo():
    """Dernière mesure de chaque capteur, avec le plus bas et le plus haut des 24 dernières heures."""
    try:
        with open(METEO_FILE, "rb") as f:
            f.seek(0, 2)
            f.seek(max(0, f.tell() - 1_500_000))
            lines = f.read().decode("utf-8", "replace").splitlines()
    except OSError:
        return {"sensors": [], "listening": RADIO.busy()}
    now, out = time.time(), {}
    for ln in lines:
        try:
            m = json.loads(ln)
            k = "%s/%s" % (m["model"], m["id"])
            at = time.mktime(time.strptime(m["time"][:19].replace("T", " "), "%Y-%m-%d %H:%M:%S"))
            t = m.get("temperature_C")
            if t is None and "temperature_F" in m:
                t = (m["temperature_F"] - 32) / 1.8
            if t is None or now - at > 86400:
                continue
            c = out.setdefault(k, {"id": k, "name": SENSORS.get(k), "min": t, "max": t})
            c.update(t=round(t, 1), hum=m.get("humidity"), low=m.get("battery_ok") == 0, at=at,
                     min=round(min(c["min"], t), 1), max=round(max(c["max"], t), 1))
        except (ValueError, KeyError, TypeError):
            continue
    order = list(SENSORS)
    for c in out.values():
        c["age"] = max(0, int(now - c.pop("at")))
    return {"sensors": sorted(out.values(), key=lambda c: (order.index(c["id"]) if c["id"] in SENSORS else 99, c["id"])),
            "listening": RADIO.busy()}


# ---------- La page ----------
class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def out(self, code, body, ctype="application/json", cache="no-store"):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/":
            self.out(200, open(os.path.join(HERE, "radio.html"), "rb").read(), "text/html; charset=utf-8")
        elif path == "/icone.png" and os.path.exists(os.path.join(HERE, "icone.png")):
            self.out(200, open(os.path.join(HERE, "icone.png"), "rb").read(), "image/png")
        elif path in ("/scene.js", "/world.js", "/pays.js", "/three.min.js") and os.path.exists(HERE + path):
            self.out(200, open(HERE + path, "rb").read(), "text/javascript; charset=utf-8", "max-age=604800" if path[1] == "t" else "no-store")
        elif path == "/boutons":
            self.out(200, {"fm": [PRESETS[x[0]] for x in FM], "am": [PRESETS[x[0]] for x in AIR],
                           "air": [PRESETS[x[0]] for x in PILOTES], "ham": [PRESETS[x[0]] for x in HAM], "relais": [PRESETS[x[0]] for x in RELAIS],
                           "monde": [dict(PRESETS[x[0]], good=bool(x[2] and kiwi.good(x[2][0], time.localtime().tm_hour))) for x in WORLD], "lan": LAN})
        elif path == "/avions":
            self.out(200, dict(RADIO.planes(), home=HOME))
        elif path == "/meteo":
            self.out(200, meteo())
        elif path == "/etat":
            self.out(200, RADIO.state())
        elif path == "/flux":
            self.stream()
        else:
            self.out(404, {"error": "?"})

    def do_POST(self):
        if self.headers.get("X-Radio") != "1":               # seulement notre page, pas un autre site
            return self.out(403, {"error": "?"})
        path = urlparse(self.path).path
        if path.startswith("/jouer/") and path[7:] in PRESETS:
            RADIO.play(path[7:])
        elif path == "/stop":
            RADIO.stop()
        elif re.fullmatch(r"/rester/(0|1[123]\d{4})", path):      # fréquence en kHz ; 0 : reprendre la recherche
            RADIO.stay(int(path[8:]))
        elif path == "/suivant":
            RADIO.next()
        else:
            return self.out(404, {"error": "?"})
        self.out(200, RADIO.state())

    def stream(self):
        q = queue.Queue(60)
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.connection.settimeout(10)
        with RADIO.clock:
            RADIO.clients.add(q)
        try:
            while True:
                try:
                    d = q.get(timeout=1)
                except queue.Empty:
                    d = bytes(AUDIO // 10)                   # silence : garde la connexion et repère les départs
                self.wfile.write(d)
        except OSError:
            pass
        finally:
            with RADIO.clock:
                RADIO.clients.discard(q)


class Server(ThreadingHTTPServer):
    daemon_threads = True


def quit_(*_):
    RADIO.stop()                                             # rend la clé avant de partir
    os._exit(0)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, quit_)
    print("Radio : http://localhost:%d  %s" % (PORT, LAN), flush=True)
    Server(("", PORT), H).serve_forever()
