"""Ondes courtes : écoute un récepteur public en ligne (KiwiSDR) sans ouvrir sa page, et cherche les voix.

On regarde toute la bande d'un coup (la « cascade » du récepteur), on se règle sur ce qui ressemble à une voix en
bande latérale unique, on vérifie en silence, puis on fait entendre. Une seule place prise, un seul récepteur à la fois.
"""
import base64, math, os, re, select, socket, struct, threading, time
import numpy as np

HOSTS = ["f5nkp.freeboxos.fr:8073", "pi3zvl.proxy.kiwisdr.com:8073", "f1jeksdr1.ddns.net:8073"]     # le dernier coupe au bout de quelques secondes (22/12)
# nom, kHz (téléphonie, région 1), mode, bonnes heures (de h1 à h2)
BANDS = {80: ("80 m", 3600, 3800, "lsb", 17, 8), 40: ("40 m", 7050, 7200, "lsb", 7, 19), 20: ("20 m", 14112, 14345, "usb", 8, 18)}
WHY = {"too_busy": "complet", "down": "à l'arrêt", "badp": "refusé", "redirect": "déplacé"}


class KiwiError(Exception):
    pass


def good(b, h):
    a, z = BANDS[b][4:6]
    return a <= h < z if a < z else h >= a or h < z


def dial(host, timeout):
    """Connexion en IPv4 d'abord : certains récepteurs annoncent une adresse IPv6 qui ne répond pas."""
    h, p = host.rsplit(":", 1)
    err = None
    for fam, kind, proto, _, addr in sorted(socket.getaddrinfo(h, int(p), type=socket.SOCK_STREAM), key=lambda a: a[0] != socket.AF_INET):
        s = socket.socket(fam, kind, proto)
        s.settimeout(timeout)
        try:
            s.connect(addr)
            return s
        except OSError as e:
            err = e
            s.close()
    raise err or OSError("adresse introuvable")


def status(host, timeout=3):
    """Infos publiques du récepteur, ou None s'il est arrêté ou complet."""
    try:
        with dial(host, timeout) as s:
            s.sendall(("GET /status HTTP/1.1\r\nHost: %s\r\nConnection: close\r\n\r\n" % host).encode())
            d = b""
            while len(d) < 8000:
                x = s.recv(4096)
                if not x:
                    break
                d += x
        head, _, body = d.partition(b"\r\n\r\n")
        if b" 200" not in head.split(b"\r\n")[0]:
            return None
        t = body.decode("utf-8", "replace")
        v = dict(re.findall(r"^(\w+)=(.*?)\r?$", t, re.M))
        return v if v.get("offline") != "yes" and int(v["users"]) < int(v["users_max"]) else None
    except (OSError, KeyError, ValueError):
        return None


class Sock:
    """Le strict nécessaire de WebSocket (RFC 6455), côté client."""
    def __init__(self, host, path):
        self.s, self.buf = dial(host, 4), b""
        self.s.sendall(("GET %s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: %s\r\n"
                        "Sec-WebSocket-Version: 13\r\n\r\n" % (path, host, base64.b64encode(os.urandom(16)).decode())).encode())
        while b"\r\n\r\n" not in self.buf:
            self._more()
        head, self.buf = self.buf.split(b"\r\n\r\n", 1)
        if b" 101" not in head.split(b"\r\n")[0]:
            raise KiwiError("refusé")

    def _more(self):
        d = self.s.recv(65536)
        if not d:
            raise KiwiError("le récepteur a coupé")
        self.buf += d

    def _need(self, n):
        while len(self.buf) < n:
            self._more()

    def ready(self, wait):
        return bool(self.buf) or bool(select.select([self.s], [], [], wait)[0])

    def frame(self, op, data):
        k, n = os.urandom(4), len(data)
        head = bytes([0x80 | op]) + (bytes([0x80 | n]) if n < 126 else bytes([0xFE]) + struct.pack(">H", n))
        self.s.sendall(head + k + bytes(c ^ k[i % 4] for i, c in enumerate(data)))

    def send(self, msg):
        self.frame(1, msg.encode())

    def recv(self):
        out = b""
        while True:
            self._need(2)
            a, b = self.buf[0], self.buf[1]
            n, i = b & 127, 2
            if n > 125:
                i = 4 if n == 126 else 10
                self._need(i)
                n = int.from_bytes(self.buf[2:i], "big")
            self._need(i + n)
            d, self.buf = self.buf[i:i + n], self.buf[i + n:]
            op = a & 15
            if op == 8:
                raise KiwiError("le récepteur a coupé")
            if op == 9:
                self.frame(10, d)
            elif op < 3:
                out += d
                if a & 0x80:
                    return out

    def close(self):
        try:
            self.frame(8, b"\x03\xe8")
        except OSError:
            pass
        self.s.close()


class Kiwi:
    """Une place sur un récepteur : le son, et la cascade de la bande."""
    def __init__(self, host):
        self.host, self.rate, self.span, self.foff = host, None, 30000.0, 0.0
        self.rows, self.lock, self.alive, self.err, self.wf = [], threading.Lock(), True, None, None
        ts = int(time.time() * 1000) % 10 ** 9
        self.snd = Sock(host, "/%d/SND" % ts)
        try:
            self.snd.send("SET auth t=kiwi p=")
            end = time.time() + 7
            while self.rate is None:
                if time.time() > end:
                    raise KiwiError("pas de réponse")
                self._msg(self.snd.recv())
            for m in ("SET squelch=0 max=0", "SET genattn=0", "SET gen=0 mix=-1", "SET ident_user=SWL", "SET compression=0",
                      "SET agc=1 hang=0 thresh=-110 slope=6 decay=1000 manGain=50", "SET keepalive"):
                self.snd.send(m)
            self.wf = Sock(host, "/%d/W/F" % ts)
            self.wf.send("SET auth t=kiwi p=")
        except BaseException:
            self.close()
            raise
        self.zoom, self.start, self.want, self.kept = 7, 0, None, 0
        threading.Thread(target=self._waterfall, daemon=True).start()

    def _msg(self, d):
        if d[:3] != b"MSG":
            return
        for pair in d[4:].decode("utf-8", "replace").split(" "):
            k, _, v = pair.partition("=")
            if k in WHY and not (k == "badp" and v == "0"):
                raise KiwiError(WHY[k])
            if k == "audio_rate":
                self.snd.send("SET AR OK in=%d out=48000" % int(v))
            elif k == "sample_rate":
                self.rate = float(v)
            elif k == "bandwidth":
                self.span = float(v) / 1000
            elif k == "freq_offset":
                self.foff = float(v)

    def _waterfall(self):
        ready, keep = False, 0
        try:
            while self.alive:
                if self.want and ready:
                    lo, self.want = self.want, None
                    self.start = lo
                    n = round((lo - self.foff) / self.span * 2 ** 14 * 1024)
                    self.wf.send("SET zoom=%d start=%d" % (self.zoom, n))
                    with self.lock:
                        self.rows, self.since = [], time.time() + 0.8       # les premières lignes sont encore à l'ancienne place
                if time.time() - keep > 1 and ready:
                    self.wf.send("SET keepalive")
                    keep = time.time()
                if not self.wf.ready(0.2):
                    continue
                d = self.wf.recv()
                if d[:3] == b"W/F":
                    row = np.frombuffer(d[16:], np.uint8)
                    if len(row) >= 1024 and time.time() > getattr(self, "since", 9e18):
                        with self.lock:
                            self.rows = self.rows[-60:] + [row[:1024].astype(np.float32)]
                else:
                    self._msg(d)
                    if b"wf_setup" in d:
                        for m in ("SET maxdb=-10 mindb=-110", "SET wf_comp=0", "SET wf_speed=4", "SET interp=13", "SET ident_user=SWL"):
                            self.wf.send(m)
                        ready = True
        except (OSError, KiwiError, ValueError) as e:
            self.err = str(e)

    def width(self):
        return self.span / 2 ** self.zoom

    def look(self, lo, hi):
        """Pointe la cascade sur la bande (centrée)."""
        self.want = max(0, (lo + hi) / 2 - self.width() / 2)

    def view(self):
        with self.lock:
            return np.array(self.rows)

    def tune(self, khz, mode):
        a, b = (-2700, -250) if mode == "lsb" else (250, 2700)
        self.snd.send("SET mod=%s low_cut=%d high_cut=%d freq=%.3f" % (mode, a, b, khz - self.foff))

    def audio(self):
        """Prochain morceau de son (-1 à 1), ou None si rien n'est arrivé."""
        if time.time() - self.kept > 1:
            self.snd.send("SET keepalive")
            self.kept = time.time()
        if not self.snd.ready(0.2):
            return None
        d = self.snd.recv()
        if d[:3] != b"SND":
            self._msg(d)
            return None
        if d[3] & 0x18:                                      # compressé ou stéréo : jamais demandé
            return None
        return np.frombuffer(d[10:10 + (len(d) - 10) // 2 * 2], ">i2").astype(np.float32) / 32768

    def close(self):
        self.alive = False
        for s in (self.snd, self.wf):
            if s:
                s.close()


def spots(rows, start, width, lo, hi, mode):
    """Fréquences (kHz) où une émission en bande latérale semble occuper la bande, de la plus forte à la plus faible."""
    hold = np.percentile(rows, 85, axis=0)                   # une voix a des trous : on garde ses pointes
    hold = np.minimum(hold - np.median(hold), 35)
    c = np.concatenate([[0], np.cumsum(hold)])
    ix = lambda f: int(np.clip(round((f - start) / width * 1024), 0, 1024))
    mean = lambda a, b: (c[max(ix(b), ix(a) + 1)] - c[ix(a)]) / max(1, ix(b) - ix(a)) if ix(a) < 1024 else 0
    s, out = (-1 if mode == "lsb" else 1), []
    for f in np.arange(math.ceil(lo * 2) / 2, hi + 0.1, 0.5):
        if s < 0 and f - 2.7 < lo or s > 0 and f + 2.7 > hi:
            continue
        band = [mean(*sorted((f + s * a, f + s * (a + 0.6)))) for a in (0.3, 0.9, 1.5, 2.1)]
        side = mean(*sorted((f - s * 0.2, f - s * 1.0)))
        if sorted(band)[1] < 2.5:                            # il faut de l'énergie dans au moins trois quarts de la bande
            continue
        score = np.mean(band) + 0.6 * band[0] - 0.8 * max(0, side) + (0.6 if f == int(f) else 0)
        if np.mean(band) > 4 and score > 4:
            out.append((float(score), float(f)))
    keep = []
    for sc, f in sorted(out, reverse=True):
        if all(abs(f - g) >= 2.5 for g in keep):
            keep.append(f)
    return keep


def voiced(y, rate):
    """(part du temps où l'on entend une corde vocale, variation de la hauteur). Marche même un peu à côté de la fréquence."""
    n = len(y)
    F = np.fft.fft(y)
    F[n // 2 + 1:] = 0
    env = np.abs(np.fft.ifft(F * 2))
    L, a, b = int(rate * 0.064), int(rate / 330), int(rate / 75)
    pitch, tot = [], 0
    ref = np.sqrt(np.mean(env ** 2)) + 1e-9
    for i in range(0, n - L - b, L // 2):
        tot += 1
        e = env[i:i + L + b]
        if np.sqrt(np.mean(e ** 2)) < 0.25 * ref:
            continue
        x = e[:L] - e[:L].mean()
        r = np.array([np.dot(x, e[k:k + L] - e[k:k + L].mean()) / (np.linalg.norm(x) * np.linalg.norm(e[k:k + L] - e[k:k + L].mean()) + 1e-9) for k in range(a, b, 2)])
        k = int(r.argmax())
        if r[k] > 0.42 and r[k] - r.min() > 0.5:
            pitch.append(rate / (a + 2 * k))
    if not tot or len(pitch) < 4:
        return 0.0, 0.0
    p = np.log2(np.array(pitch))
    return len(pitch) / tot, float(np.percentile(p, 85) - np.percentile(p, 15))


def is_voice(y, rate):
    v, var = voiced(y, rate)
    return v > 0.2 and 0.03 < var < 1.7


class World:
    """La recherche : passe d'une bande à l'autre, s'arrête sur une voix, « Suivant » repart."""
    TEST, STAY = 1.5, 9.0
    SKIP = 600

    def __init__(self, bands, stop):
        self.bands, self.stop, self.i = bands, stop, 0
        self.cur = self.open = None
        self.skip, self.fails, self.checked, self.testing, self.bars = {}, {}, 0, 0, []
        self.at = None
        self.k, self.where, self.jump, self.bad = None, "", False, {}

    @property
    def band(self):
        return self.bands[self.i % len(self.bands)]

    def next(self, now=None):
        self.jump = True

    def _connect(self):
        why = []
        for h in HOSTS:
            if self.stop.is_set() or self.bad.get(h, 0) > time.time():
                continue
            st = status(h)
            if not st:
                why.append("complet ou arrêté")
                continue
            try:
                self.k = Kiwi(h)
                self.where = (st.get("loc") or "").split(",")[0].strip()[:40]
                g = re.findall(r"-?\d+(?:\.\d+)?", st.get("gps", ""))     # position publiée par le récepteur, arrondie
                self.at = [round(float(v), 1) for v in g[:2]] if len(g) > 1 else None
                print("%s ondes courtes : %s" % (time.strftime("%H:%M:%S"), h), flush=True)
                return
            except (OSError, KiwiError) as e:
                why.append(str(e))
                self.bad[h] = time.time() + 120
                print("%s %s : %s" % (time.strftime("%H:%M:%S"), h, e), flush=True)
        raise KiwiError("Aucun récepteur en ligne n'est libre pour l'instant. Réessaie dans quelques minutes.")

    def _hear(self, f, mode, secs, first=0.0):
        """Écoute en silence, après avoir laissé le temps au réglage d'arriver."""
        self.k.tune(f, mode)
        t0, out, n = time.time(), [], 0
        while n < secs * self.k.rate and time.time() - t0 < first + secs + 3 and not self.stop.is_set() and not self.jump:
            y = self.k.audio()
            if y is not None and time.time() - t0 > first:
                out.append(y)
                n += len(y)
        return np.concatenate(out) if out else np.zeros(0, np.float32)

    def run(self, emit):
        """emit(son, rythme) reçoit ce qui doit être entendu."""
        try:
            self._connect()
            while not self.stop.is_set():
                try:
                    self._pass(emit)
                except (OSError, KiwiError) as e:            # temps d'écoute fini, coupure : on passe au récepteur suivant
                    if self.stop.is_set():
                        return
                    print("%s %s : %s" % (time.strftime("%H:%M:%S"), self.k.host, e), flush=True)
                    self.bad[self.k.host] = time.time() + 900
                    self.k.close()
                    self.cur = self.open = None
                    self._connect()
        finally:
            if self.k:
                self.k.close()

    def _pass(self, emit):
        name, lo, hi, mode = BANDS[self.band][:4]
        self.jump = False
        self.k.look(lo, hi)
        found, t0 = False, time.time()
        rounds = 1 if len(self.bands) > 1 else 3
        while rounds and not self.stop.is_set() and not self.jump:
            rows, t1 = [], time.time()
            while not self.stop.is_set() and not self.jump:  # deux secondes de cascade
                self.k.audio()
                rows = self.k.view()
                if self.k.err:
                    raise KiwiError(self.k.err)
                if len(rows) >= 12 and time.time() - t0 > 2.6:
                    break
                if time.time() - t1 > 12:
                    raise KiwiError("pas d'image de la bande")
            if self.stop.is_set() or self.jump:
                return
            q = np.percentile(rows, 85, axis=0)
            a, b = [int(np.clip((f - self.k.start) / self.k.width() * 1024, 0, 1024)) for f in (lo, hi)]
            q = np.clip(q - np.median(q), 0, 40)[a:b]
            self.bars = [int(x.max()) for x in np.array_split(q, 73)] if len(q) >= 73 else []
            now = time.time()
            todo = [f for f in spots(rows, self.k.start, self.k.width(), lo, hi, mode) if self.skip.get(f, 0) < now][:14]
            for n, f in enumerate(todo):
                self.testing = len(todo) - n
                y = self._hear(f, mode, self.TEST, 0.55)
                if n < 3 and not self.fails.get(f) and not self.stop.is_set() and not self.jump and not is_voice(y, self.k.rate):
                    y = np.concatenate([y, self._hear(f, mode, self.TEST)])[-int(self.TEST * 1.6 * self.k.rate):]      # peut-être une pause entre deux phrases
                if self.stop.is_set() or self.jump:
                    break
                if is_voice(y, self.k.rate):
                    found = True
                    self.testing = 0
                    self._stay(f, mode, y, emit)
                    if self.stop.is_set() or self.jump:
                        break
                else:
                    self.checked += 1
                    c = self.fails[f] = self.fails.get(f, 0) + 1
                    self.skip[f] = time.time() + min(600, 8 * 2 ** c)
            self.testing = 0
            rounds -= 1
        if not self.jump:
            self.i += 1

    def _stay(self, f, mode, y, emit):
        print("%s %.1f kHz %s VOIX" % (time.strftime("%H:%M:%S"), f, mode), flush=True)
        self.cur, self.open, last, mem, n = f, True, time.time(), [y], 0
        self.fails.pop(f, None)
        emit(y, self.k.rate)
        while not self.stop.is_set() and not self.jump:
            y = self.k.audio()
            if y is None:
                continue
            emit(y, self.k.rate)
            mem.append(y)
            n += len(y)
            if n > self.k.rate * 0.8:
                n, z = 0, np.concatenate(mem)[-int(self.k.rate * 1.8):]
                mem = [z]
                self.open = bool(is_voice(z, self.k.rate))
                if self.open:
                    last = time.time()
            if time.time() - last > self.STAY:               # plus personne : on repart chercher
                break
        self.skip[f] = time.time() + (self.SKIP if self.jump else 20)
        for g in (f - 0.5, f + 0.5, f - 1, f + 1):
            self.skip[g] = self.skip[f]
        self.cur = self.open = None
        if self.jump:                                        # « Suivant » : reste sur la même bande
            self.jump = False


class Up:
    """Rythme du récepteur (12 kHz environ) vers 48 kHz, sans clic entre les morceaux."""
    def __init__(self, low, out=48000):
        self.low, self.out, self.pos, self.prev = low, out, 0.0, np.zeros(1, np.float32)

    def __call__(self, y, rate):
        x = np.concatenate([self.prev, y])
        t = np.arange(self.pos, len(x) - 1, rate / self.out)
        r = np.interp(t, np.arange(len(x)), x).astype(np.float32)
        self.pos = (t[-1] + rate / self.out if len(t) else self.pos) - (len(x) - 1)
        self.prev = x[-1:]
        return self.low(r) if len(r) else r
