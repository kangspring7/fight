"""Build the game's original foley, weather beds and musical cues; no recorded samples."""
from __future__ import annotations

import argparse
import json
import subprocess
import uuid
import wave
from pathlib import Path

import imageio_ffmpeg
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT / "client/assets/resources/audio"
RATE = 44100
DEMO_TURN_AT = 2.8
DEMO_WARN_AT = DEMO_TURN_AT - 1
TAU = 2 * np.pi
DURATIONS = {
    "sunny": 6., "rainy": 6., "foggy": 6., "board": 3.,
    "lecture": .56, "slurp": .53, "crunch": .36, "spicy": .28,
    "water_open": .30, "soda_open": .67, "burp": .47, "tofu": .32, "bubble": .22,
    "timi": .56, "shout": .65, "warn": .36, "scan": .61,
    "quiz": .76, "bell": 2.15, "cover": .44, "gaze": .27, "correct": .50, "wrong": .59,
}


def timeline(seconds: float) -> np.ndarray:
    return np.arange(round(seconds * RATE)) / RATE


def tone(t: np.ndarray, start: float, end: float | None = None) -> np.ndarray:
    # Integrating a linear chirp avoids discontinuities from changing frequency.
    slope = 0 if end is None else (end - start) / max(t[-1], 1 / RATE)
    return np.sin(TAU * (start * t + .5 * slope * t**2))


def envelope(t: np.ndarray, attack=.008, release=.025, decay=0.) -> np.ndarray:
    edges = np.minimum(np.clip(t / attack, 0, 1), np.clip((t[-1] - t) / release, 0, 1))
    return (.5 - .5 * np.cos(np.pi * edges)) * np.exp(-decay * t)


def noise(rng, t, low, high):
    """Shape the spectrum with smooth roll-offs instead of clipping white noise."""
    frequencies = np.fft.rfftfreq(len(t), 1 / RATE)
    upper = 1 / (1 + (frequencies / high) ** 6)
    lower = 1 - 1 / (1 + (frequencies / low) ** 6)
    samples = np.fft.irfft(np.fft.rfft(rng.standard_normal(len(t))) * lower * upper, n=len(t))
    return samples / max(np.sqrt(np.mean(samples**2)), 1e-8)


def place(buffer: np.ndarray, seconds: float, samples: np.ndarray, gain=1.) -> None:
    start = round(seconds * RATE)
    count = min(len(samples), len(buffer) - start)
    if count > 0:
        buffer[start:start+count] += samples[:count] * gain


def strike(seconds, hz, partials=(1., 2.65, 4.12)):
    t = timeline(seconds)
    result = np.zeros(len(t))
    for i, multiple in enumerate(partials):
        decay = (3.8 + i * 2) / seconds
        result += tone(t, hz * multiple) * np.exp(-decay * t) / (i + 1.25)
    return result * envelope(t, .002, .015)


def voiced(seconds, start, end, formants):
    t = timeline(seconds)
    phase = np.cumsum(np.linspace(start, end, len(t)) * (1 + .017 * np.sin(36*t))) * TAU / RATE
    result = np.zeros(len(t))
    for k in range(1, 34):
        hz = (start + end) * .5 * k
        resonance = .12 + sum(np.exp(-.5 * ((hz - f) / w)**2) for f, w in formants)
        result += np.sin(k * phase) * resonance / k**.9
    return result * envelope(t, .014, .040)


def weather(key, t, rng):
    # Long beds use independently placed events inside a quiet room tone.
    phase = TAU * t / DURATIONS[key]
    out = noise(rng, t, 75, 570) * (.08 + .022 * np.sin(phase))
    if key == "sunny":
        for at, hz, delta in [(.43, 2020, 620), (.69, 2540, -390), (2.42, 1840, 750),
                              (3.98, 2260, 520), (4.26, 2910, -640)]:
            n = timeline(.14)
            bird = tone(n, hz, hz + delta) + .14 * tone(n, 2 * hz, 2 * (hz + delta))
            place(out, at, bird * envelope(n, .03, .065), .45)
    elif key == "rainy":
        out += noise(rng, t, 550, 4900) * (.20 + .035 * np.sin(phase * 2))
        for at in rng.uniform(.05, t[-1] - .10, 145):
            hz = rng.uniform(670, 1750)
            place(out, at, strike(.085, hz, (1., 1.75)), rng.uniform(.12, .36))
    else:
        out += noise(rng, t, 140, 1000) * (.17 + .10 * np.sin(phase))
        out += .03 * np.sin(phase * 690)
    return out * envelope(t, .04, .06)


def render_clip(key: str) -> np.ndarray:
    t = timeline(DURATIONS[key])
    rng = np.random.default_rng(int.from_bytes(key.encode(), "little"))
    out = np.zeros(len(t))
    if key in ("sunny", "rainy", "foggy"):
        out = weather(key, t, rng)
    elif key == "board":
        for at, length in [(.15,.20), (.43,.26), (.85,.12), (1.02,.29), (1.7,.32), (2.14,.14), (2.44,.30)]:
            s = timeline(length)
            grit = noise(rng, s, 1500, 5200) * (.58 + .20 * tone(s, 28, 70))
            squeak = .17 * tone(s, rng.uniform(1300, 2100), rng.uniform(2100, 3200))
            place(out, at, (grit + squeak) * envelope(s, .025, .055), rng.uniform(.7, 1))
    elif key in ("lecture", "shout", "burp"):
        if key == "burp":
            out = voiced(t[-1] + 1/RATE, 142, 57, [(310,130), (780,170), (1240,240)])
            out *= .55 + .45 * tone(t, 26, 14)
        else:
            syllables = ([(.01, .15, 153, 169), (.19, .13, 183, 154), (.34, .18, 145, 118)]
                         if key == "lecture" else [(.01, .21, 235, 312), (.26, .34, 335, 210)])
            for at, length, a, b in syllables:
                place(out, at, voiced(length, a, b, [(500,115), (1330,210), (2400,220)]))
    elif key in ("crunch", "spicy", "tofu"):
        if key == "crunch":
            for at in [.015, .04, .081, .17, .21, .25]:
                n = timeline(.066)
                place(out, at, noise(rng, n, 850, 8200) * envelope(n, .001, .012, 61),
                      rng.uniform(.60, 1))
        else:
            for at in [.025, .15]:
                n = timeline(.085)
                food = (.42 * noise(rng, n, 580, 2100) if key == "spicy"
                        else tone(n, 390, 140) + .19 * noise(rng, n, 90, 420))
                place(out, at, food * envelope(n, .005, .025, 12))
    elif key == "slurp":
        out = (.5 * noise(rng, t, 620, 2450) + .30 * tone(t, 235, 610))
        out *= (.68 + .32 * tone(t, 20, 38)) * envelope(t, .06, .055)
    elif key in ("water_open", "soda_open", "bubble"):
        n = timeline(.064)
        snap = noise(rng, n, 740, 6700) * envelope(n, .001, .016, 72)
        place(out, .012, snap)
        if key == "water_open":
            place(out, .050, strike(.125, 730, (1., 2.45)), .8)
            place(out, .112, snap, .28)
        elif key == "soda_open":
            out += noise(rng, t, 1700, 8300) * envelope(t, .021, .14, 4.7) * .60
        else:
            n = timeline(.12)
            place(out, .008, tone(n, 1190, 155) * envelope(n, .002, .03, 36), 1.40)
    elif key == "cover":
        for at, hz, length in [(.0, 2900, .18), (.12, 4400, .20)]:
            n = timeline(length)
            place(out, at, noise(rng, n, 540, hz) * envelope(n, .04, .08), .50)
        place(out, .26, strike(.15, 162, (1., 1.83)), .74)
    elif key == "scan":
        # A low desk knock and a rising cloth swish mark the teacher's turn.
        out += noise(rng, t, 280, 2550) * envelope(t, .18, .29) * .22
        place(out, .19, strike(.32, 142, (1., 1.62, 3.61)), 1.4)
        place(out, .22, strike(.35, 245), .36)
    elif key == "bell":
        for at, hz in [(.005, 690), (.37, 690), (.82, 865)]:
            place(out, at, strike(1.30, hz, (1., 2.39, 2.96, 4.16, 5.28)), .85)
    else:
        # A distinct rhythm/interval for warning, question, answer, phone and glance.
        notes = {
            "warn": [(0, 820, .15), (.16, 1190, .18)],
            "quiz": [(0, 584, .32), (.18, 735, .34), (.39, 826, .34)],
            "gaze": [(0, 985, .10), (.07, 1315, .17)],
            "timi": [(0, 740, .19), (.20, 988, .33)],
            "correct": [(0, 657, .23), (.12, 830, .23), (.25, 988, .24)],
            "wrong": [(0, 325, .28), (.22, 230, .35)],
        }
        for at, hz, seconds in notes[key]:
            place(out, at, strike(seconds, hz, (1., 2., 3.02)))
    out -= np.mean(out)
    # Keep concurrent cues below full scale; let softer chewing remain quiet.
    level = {"lecture": .44, "spicy": .32, "tofu": .40, "board": .42}.get(key, .75)
    out *= level / max(np.max(np.abs(out)), 1e-8)
    return out.astype(np.float32)


def write_assets() -> None:
    AUDIO.mkdir(parents=True, exist_ok=True)
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    for key in DURATIONS:
        target = AUDIO / (key + ".mp3")
        cmd = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-f", "f32le",
               "-ar", str(RATE), "-ac", "1", "-i", "pipe:0", "-map_metadata", "-1",
               "-c:a", "libmp3lame", "-b:a", "72k", str(target)]
        subprocess.run(cmd, input=render_clip(key).astype("<f4").tobytes(), check=True)
        meta = target.with_suffix(".mp3.meta")
        if not meta.exists():
            # Stable UUIDs keep Creator references intact across clean checkouts.
            uid = uuid.uuid5(uuid.NAMESPACE_URL, "classroom-snack/resources/audio/" + key)
            metadata = {"ver": "1.0.0", "importer": "audio-clip", "imported": True,
                        "uuid": str(uid), "files": [".json", ".mp3"], "subMetas": {},
                        "userData": {"downloadMode": 0}}
            meta.write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(DURATIONS)} MP3 assets in {AUDIO}")


def decode_audio(path: Path, ffmpeg: str, channels: int) -> np.ndarray:
    stream = subprocess.check_output([ffmpeg, "-v", "error", "-i", str(path), "-map", "0:a:0",
                                      "-f", "f32le", "-ac", str(channels), "-ar", str(RATE), "pipe:1"])
    return np.frombuffer(stream, dtype="<f4").reshape(-1, channels)


def write_demo_mix(destination: Path, ffmpeg: str) -> None:
    """Read the actual game assets and pan students into their four pictured seats."""
    mix = np.zeros((RATE * 5, 2), dtype=np.float64)
    cache = {}

    def cue(key, at, volume, pan=0., duration=None):
        if key not in cache:
            cache[key] = decode_audio(AUDIO / (key + ".mp3"), ffmpeg, 1)[:, 0]
        samples = cache[key]
        if duration is not None:
            samples = samples[:round(duration * RATE)]
        start = round(at * RATE)
        count = min(len(samples), len(mix)-start)
        # Equal-power pan keeps the focused seat local without losing a side in mono.
        gains = np.array([np.cos((pan + 1)*np.pi/4), np.sin((pan + 1)*np.pi/4)])
        mix[start:start+count] += samples[:count, None] * (volume * gains)

    cue("sunny", 0, .47)
    cue("board", 0, .53, duration=DEMO_WARN_AT)
    for at in (.08, .89, 1.83):
        cue("slurp", at, .72, -.74)
    for at in (.37, 1.32, 2.03):
        cue("crunch", at, .69, .72)
        cue("spicy", at + .08, .55, -.32)
    for at in (.77, 1.72):
        cue("tofu", at, .55, .34)
    cue("lecture", 1.15, .43)
    cue("warn", DEMO_WARN_AT, .92)
    cue("scan", DEMO_TURN_AT, .90)
    cue("cover", 2.84, .66, .30)
    cue("quiz", 3.50, .86)
    mix *= envelope(timeline(5.), .014, .065)[:, None]
    mix *= min(1., .88 / max(np.max(np.abs(mix)), 1e-8))
    with wave.open(str(destination), "wb") as wav:
        wav.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
        wav.writeframes(np.round(mix * 32767).astype("<i2").tobytes())


def check_exports() -> None:
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    identifiers = set()
    for key, length in DURATIONS.items():
        clip = AUDIO / (key + ".mp3")
        samples = decode_audio(clip, ffmpeg, 1)
        meta = json.loads(clip.with_suffix(".mp3.meta").read_text(encoding="utf-8"))
        if (meta["importer"] != "audio-clip" or meta["uuid"] in identifiers or
                abs(len(samples) / RATE - length) > .001 or
                not .015 < np.sqrt(np.mean(samples**2)) < .7 or np.max(np.abs(samples)) >= 1):
            raise ValueError(f"Unexpected import metadata, level or duration in {clip}")
        identifiers.add(meta["uuid"])
    print(f"[PASS] {len(identifiers)} distinct Creator AudioClips decoded at their intended lengths")

    movie = decode_audio(ROOT / "output/classroom_demo.mp4", ffmpeg, 2)
    if len(movie) != RATE * 5 or np.max(np.abs(movie)) >= 1:
        raise ValueError("Unexpected level or duration in stereo demo soundtrack")
    for key, at in [("warn", DEMO_WARN_AT), ("scan", DEMO_TURN_AT), ("quiz", 3.5)]:
        reference = decode_audio(AUDIO / (key + ".mp3"), ffmpeg, 1)[:, 0]
        start = round(RATE * at)
        section = movie[start:start+len(reference)].mean(axis=1)
        if np.corrcoef(reference, section)[0, 1] < .65:
            raise ValueError(f"Expected {key} at {at:.1f}s in the movie")
    print("[PASS] Five-second stereo soundtrack with warning, scan and quiz cues at their picture cuts")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Decode and validate the shipped audio and MP4")
    if parser.parse_args().check:
        check_exports()
    else:
        write_assets()
