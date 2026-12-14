"""Rebuild the bundled trio samples. See vendor/studio/README.md for inputs and licenses."""
import argparse
import re
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf


def write(dest, samples, rate, seconds, level, *, cents=0, fade=0.45, highpass=25):
    """Match levels over the attack and first decay. The player applies the velocity curve."""
    x = samples[:round(rate * seconds)].copy()
    rms = np.mean(x[:rate // 3] ** 2) ** 0.5
    x *= min(10 ** (level / 20) / rms, 0.84 / np.max(abs(x)))
    attack = round(rate * 0.0007)
    release = min(round(rate * fade), len(x) // 2)
    x[:attack] *= np.linspace(0, 1, attack)[:, None]
    x[-release:] *= np.linspace(1, 0, release)[:, None] ** 2
    dest.parent.mkdir(parents=True, exist_ok=True)
    # Correct pitch before conversion so playback only needs to transpose to nearby keys.
    rate = round(rate * 2 ** (cents / 1200))
    subprocess.run([
        "ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(rate),
        "-ac", str(x.shape[1]), "-i", "pipe:0", "-af", f"highpass=f={highpass}",
        "-ar", "44100", "-codec:a", "libmp3lame", "-q:a", "2", "-map_metadata", "-1", str(dest),
    ], input=x.astype("<f4").tobytes(), check=True)


def piano(src, out):
    def values(name):
        text = (src / "Data" / name).read_text()
        return [int(n) for n in re.findall(r"\$(?:TUNE|OFF)\d+\s+(-?\d+)", text)]

    tuning = values("tune_ret.txt")
    offsets = {v: values(f"vel_{v:02}.txt") for v in (3, 6, 8, 10, 12, 15)}
    for i, key in enumerate(range(21, 109, 3)):
        note = ("C", "D#", "F#", "A")[(key % 12) // 3] + str(key // 12 - 1)
        for v, offset in offsets.items():
            x, rate = sf.read(src / "Samples" / f"{note}v{v}.flac", always_2d=True)
            start = max(0, offset[i] - round(0.004 * rate))
            write(out / f"c5/{key}-{v}.mp3", x[start:], rate, 6 if key < 84 else 4,
                  -19, cents=tuning[i], fade=1.2, highpass=17)
        if key <= 87:
            x, rate = sf.read(src / "Samples" / f"harmL{note}.flac", always_2d=True)
            write(out / f"release/{key}.mp3", x, rate, 1.4, -36, cents=tuning[i])


def bass(src, out):
    # Center the sustained part of each pluck, keeping its initial pitch bend.
    corrections = [20, 8, 15, 21, 2, -5, -4, -7, 14, 6, 10]
    for key, cents in zip(range(27, 58, 3), corrections):
        note = ("c", "eb", "gb", "a")[(key % 12) // 3] + str(key // 12 - 1)
        for v in (2, 3):
            for take in (1, 2):
                x, rate = sf.read(src / "Samples/pizz" / f"{note}_vl{v}_rr{take}.wav", always_2d=True)
                write(out / f"bass/{key}-{v}-{take}.mp3", x, rate, 3.1, -18, cents=cents)


def kit(src, out):
    # Articulation, source velocities, decay limit and reference level in dBFS.
    voices = {
        "ride": ("ride_ride", [1, 2, 3], 4.2, -30),
        "hat": ("hh_closed", [1, 2, 3], 0.55, -33),
        "pedal": ("hh_pedal", [1, 2], 0.7, -32),
        "ohat": ("hh_half", [1, 2], 1.4, -30),
        "crash": ("crash_crash", [1, 2], 5.4, -26),
        "kick": ("kick_snon", [1, 2, 3], 1.4, -19),
        "snare": ("snare_center", [5, 15, 26], 1.5, -24),
        "rim": ("snare_crossstick", [4, 9, 13], 1.2, -27),
    }
    for name, (tag, levels, seconds, level) in voices.items():
        for layer, velocity in enumerate(levels):
            for take in range(3):
                hit = (f"vl{velocity + take}" if name in ("snare", "rim")
                       else f"vl{velocity}_rr{take + 1}")

                def read(mic):
                    filename = f"{mic}_{tag}_{hit}.flac"
                    return sf.read(src / "Samples" / mic / tag.split("_")[0] / filename, always_2d=True)

                x, rate = read("oh")
                if name in ("kick", "snare", "rim"):
                    close, _ = read("kickmic" if name == "kick" else "snaremic")
                    x += close * (0.42 if name == "kick" else 0.75)
                write(out / f"kit/{name}-{layer}-{take}.mp3", x, rate, seconds, level,
                      fade=seconds / 3, highpass=30 if name == "kick" else 85)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path, help="Parent of the three SFZ sample libraries")
    root = parser.parse_args().sources
    destination = Path(__file__).resolve().parents[1] / "vendor/studio"
    piano(root / "SalamanderGrandPiano", destination)
    bass(root / "karoryfer.meatbass", destination)
    kit(root / "virtuosity_drums", destination)
