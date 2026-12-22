#!/usr/bin/env python3
"""Radio en un bouton : page à gros boutons (Mac et iPhone) qui écoute avec la clé RTL-SDR.

rtl_sdr (déjà installé avec rtl_433) donne le signal brut, numpy le transforme en son,
la page le joue. Sans auditeur, la clé est rendue toute seule aux relevés météo.
"""
import json, os, queue, shutil, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("RADIO_PORT", 8090))
FS = 960_000            # échantillons par seconde demandés à la clé
AUDIO = 48_000          # son envoyé à la page (mono, 16 bits)
BLOCK = FS // 20        # 50 ms
MAX_H = 2               # arrêt tout seul après 2 h (la météo attend pendant l'écoute)
NO_LISTENER = 8         # secondes sans auditeur avant de rendre la clé
GAINS = [0.9, 7.7, 14.4, 20.7, 28.0, 33.8, 40.2, 49.6]
GAIN_FILE = os.path.join(HERE, "gains.json")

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
AIR = [("orlyfr", "Orly en français", 126.5), ("orlyen", "Orly en anglais", 131.35)]
HAM = [
    ("cherche", "Trouver quelqu'un", None, "Cherche tout seul et s'arrête dès que ça parle"),
    ("issy", "Relais d'Issy", 145.325, "Le plus animé : 8 h et 20 h"),
]
SCAN = [round(145.2 + i * 0.0125, 4) for i in range(49)]   # 145,200 à 145,800
SCAN_CENTER = 145.50625
KNOWN = {145.325: "Relais d'Issy", 145.5: "Canal d'appel", 145.8: "Station spatiale (ISS)"}

PRESETS = {}
for i, n, f in FM:
    PRESETS[i] = {"id": i, "name": n, "mhz": f, "mode": "fm"}
for i, n, f in AIR:
    PRESETS[i] = {"id": i, "name": n, "mhz": f, "mode": "am"}
for i, n, f, note in HAM:
    PRESETS[i] = {"id": i, "name": n, "mhz": f, "mode": "nfm" if f else "scan", "note": note}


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
    def __init__(self, shift):
        self.w, self.n = shift / FS, 0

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
        self.mix, self.f1 = Mixer(shift), Fir(lowpass(100e3, FS, 65), 4)
        self.d, self.f2 = Discri(), Fir(lowpass(15e3, FS / 4, 129), 5)
        a = np.exp(-1 / (AUDIO * 50e-6))                     # désaccentuation 50 µs (Europe)
        self.de = Fir(((1 - a) * a ** np.arange(24)).astype(np.float32))
        self.gain = (FS / 4) / (2 * np.pi * 75e3) * 0.7

    def __call__(self, x):
        return self.de(self.f2(self.d(self.f1(self.mix(x))))) * self.gain


class Narrow:
    """Radioamateurs (FM étroite) ou avions (AM)."""
    def __init__(self, shift, am=False):
        self.am = am
        self.mix, self.f1 = Mixer(shift), Fir(lowpass(18e3, FS, 241), 20)
        self.f2, self.d = Fir(lowpass(4.5e3 if am else 7e3, AUDIO, 129)), Discri()
        band = lowpass(3400, AUDIO, 401) - lowpass(280, AUDIO, 401)   # voix seule, sans la tonalité grave des relais
        self.voice, self.lev = Fir(band), 0.05
        self.dev = 0.0

    def __call__(self, x):
        z = self.f2(self.f1(self.mix(x)))
        if self.am:
            e = np.abs(z)
            self.lev = 0.9 * self.lev + 0.1 * float(e.mean()) if self.lev else float(e.mean())
            return self.voice((e / max(self.lev, 1e-6)).astype(np.float32)) * 0.6
        a = self.voice(self.d(z) * (AUDIO / (2 * np.pi * 3500)))
        self.dev = float(a.std())
        return a * 0.6


NFFT = 4800                                                  # cases de 200 Hz


def psd(x):
    seg = x[:len(x) // NFFT * NFFT].reshape(-1, NFFT) * np.hanning(NFFT).astype(np.float32)
    return np.fft.fftshift((np.abs(np.fft.fft(seg, axis=1)) ** 2).mean(0))


def snr(p, offset):
    """dB au-dessus du souffle, pour un canal à `offset` Hz du centre."""
    c = NFFT // 2 + int(round(offset / 200))
    return 10 * np.log10(p[c - 25:c + 26].mean() / np.median(p))


class Squelched:
    """Un canal fixe, muet quand personne ne parle."""
    OPEN, HOLD = 7.0, 4.5

    def __init__(self, off):
        self.off, self.dem, self.open, self.last = off, Narrow(off), False, 0

    def __call__(self, x, now):
        s = snr(psd(x), self.off)
        if s > (self.HOLD if self.open else self.OPEN):
            self.open, self.last = True, now
        elif now - self.last > 0.25:
            self.open = False
        y = self.dem(x)
        return y if self.open else y * 0


class Scanner:
    """Regarde les 49 canaux à la fois et s'arrête sur celui qui parle."""
    HANG = 4.0           # on reste un peu : la réponse arrive souvent sur le même canal
    IGNORE = 600

    def __init__(self):
        self.ch, self.dem, self.open, self.last, self.flat = None, None, False, 0, None
        self.skip, self.prev, self.devs, self.last_open = {}, None, [], 0

    def next(self, now):
        if self.ch:
            self.skip[self.ch] = now + self.IGNORE
        self.ch, self.open = None, False

    def __call__(self, x, now):
        p = psd(x)
        lv = {f: snr(p, (f - SCAN_CENTER) * 1e6) for f in SCAN if self.skip.get(f, 0) < now}
        if self.ch:
            if lv.get(self.ch, 0) > Squelched.HOLD:
                self.open, self.last = True, now
            elif now - self.last > 0.25:
                self.open = False
            if now - self.last > self.HANG:
                self.ch = None
        if not self.ch and lv:
            best = max(lv, key=lv.get)
            hit = best if lv[best] > Squelched.OPEN else None
            if hit and hit == self.prev:                     # deux fois de suite : pas un parasite
                self.ch, self.open, self.last, self.flat = hit, True, now, now
                self.devs, self.last_open = [], now
                self.dem = Narrow((hit - SCAN_CENTER) * 1e6)
            self.prev = hit
        if not self.ch:
            return np.zeros(len(x) // 20, np.float32)
        y = self.dem(x)
        if not self.open:
            self.flat, self.devs = now, []
        elif now - self.last_open > 0.3:                     # on laisse passer le début, irrégulier
            self.devs.append(self.dem.dev)
        if now - self.flat > 8:                              # une voix monte et descend ; un parasite ou du
            lo, hi = np.percentile(self.devs, [10, 90])      # numérique garde le même niveau : on l'ignore
            if hi < 1.8 * lo:
                self.next(now)
            self.flat, self.devs = now, []
        return y if self.open else y * 0


# ---------- La clé ----------
def rtl_sdr_path():
    for p in (os.environ.get("RTL_SDR"), shutil.which("rtl_sdr"), "/opt/homebrew/bin/rtl_sdr", "/usr/local/bin/rtl_sdr"):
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
        self.cur, self.err, self.level, self.eng = None, "", 0.0, None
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
            self.thread.join(6)
        self.thread, self.cur, self.eng, self.level = None, None, None, 0.0

    def next(self):
        e = self.eng
        if isinstance(e, Scanner):
            e.next(time.time())

    def state(self):
        c, e = self.cur, self.eng
        s = {"id": c and c["id"], "name": c and c["name"], "mhz": c and c["mhz"], "err": self.err,
             "level": round(self.level, 3), "ready": e is not None, "open": True}
        if isinstance(e, Scanner):
            ch = e.ch
            s.update(mhz=ch, open=bool(ch and e.open), found=KNOWN.get(ch, "Radioamateur") if ch else None)
        elif isinstance(e, Squelched):
            s["open"] = e.open
        return s

    def _open(self, center, gain):
        exe = rtl_sdr_path()
        if not exe:
            raise RadioError("Il manque le programme de la clé (rtl_sdr).")
        if running("SDR++") or running("sdrpp"):
            raise RadioError("SDR++ utilise la clé. Ferme-le, puis remets « Clé radio » sur Météo dans Home Assistant.")
        for _ in range(4):
            if running("rtl_433"):                           # relevé météo en cours : il recommencera dans 5 minutes
                subprocess.run(["pkill", "-x", "rtl_433"], capture_output=True)
                time.sleep(0.6)
            p = subprocess.Popen([exe, "-f", str(int(round(center * 1e6))), "-s", str(FS), "-g", str(gain),
                                  "-b", "65536", "-"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            first = p.stdout.read(BLOCK * 2)
            if len(first) == BLOCK * 2:
                return p
            self._close(p)
            time.sleep(0.7)
        raise RadioError("La clé radio ne répond pas. Débranche-la et rebranche-la, puis réessaie.")

    @staticmethod
    def _close(p):
        p.terminate()
        try:
            p.wait(1.5)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()
        p.stdout.close()

    def _run(self, c, stop):
        p = None
        try:
            off = 0 if c["mode"] == "scan" else 200e3        # à côté du centre, où la clé a un parasite
            center = SCAN_CENTER if c["mode"] == "scan" else c["mhz"] - 0.2
            key = c["mode"]
            gi = min(max(int(self.gains.get(key, 2 if key == "fm" else 5)), 0), len(GAINS) - 1)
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
            if self.gains.get(key) != gi:
                self.gains[key] = gi
                try:
                    json.dump(self.gains, open(GAIN_FILE, "w"))
                except OSError:
                    pass
            eng = {"fm": Wide, "am": lambda o: Narrow(o, True), "nfm": Squelched}[key](off) if key != "scan" else Scanner()
            timed, start = key in ("nfm", "scan"), time.time()
            self.eng = eng
            while not stop.is_set():
                raw = p.stdout.read(BLOCK * 2)
                if len(raw) < BLOCK * 2:
                    raise RadioError("La clé radio s'est arrêtée. Vérifie qu'elle est bien branchée.")
                x = np.frombuffer(raw, np.uint8).astype(np.float32).reshape(-1, 2) / 127.5 - 1
                x = (x[:, 0] + 1j * x[:, 1]).astype(np.complex64)
                x -= x.mean()
                y = eng(x, time.time()) if timed else eng(x)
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


# ---------- La page ----------
class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def out(self, code, body, ctype="application/json"):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/":
            self.out(200, open(os.path.join(HERE, "radio.html"), "rb").read(), "text/html; charset=utf-8")
        elif path == "/icone.png" and os.path.exists(os.path.join(HERE, "icone.png")):
            self.out(200, open(os.path.join(HERE, "icone.png"), "rb").read(), "image/png")
        elif path == "/boutons":
            self.out(200, {"fm": [PRESETS[x[0]] for x in FM], "am": [PRESETS[x[0]] for x in AIR],
                           "ham": [PRESETS[x[0]] for x in HAM], "lan": LAN})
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


if __name__ == "__main__":
    print("Radio : http://localhost:%d  %s" % (PORT, LAN), flush=True)
    Server(("", PORT), H).serve_forever()
