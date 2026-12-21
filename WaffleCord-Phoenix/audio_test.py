"""Synthetic samples only. Run selected Phoenix x64 audio routines under Unicorn."""

import ctypes as ct
import hashlib
import math
import os
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "work/python"))
import pefile
from unicorn import UC_ARCH_X86, UC_HOOK_MEM_INVALID, UC_MODE_64, Uc, UcError
from unicorn.x86_const import (
    UC_X86_REG_EAX,
    UC_X86_REG_EFLAGS,
    UC_X86_REG_GS_BASE,
    UC_X86_REG_R8,
    UC_X86_REG_R9,
    UC_X86_REG_R10,
    UC_X86_REG_R12,
    UC_X86_REG_R13,
    UC_X86_REG_R15,
    UC_X86_REG_RAX,
    UC_X86_REG_RBP,
    UC_X86_REG_RBX,
    UC_X86_REG_RCX,
    UC_X86_REG_RDI,
    UC_X86_REG_RDX,
    UC_X86_REG_RIP,
    UC_X86_REG_RSI,
    UC_X86_REG_RSP,
    UC_X86_REG_XMM6,
    UC_X86_REG_XMM7,
    UC_X86_REG_XMM8,
)

B = 0x180000000
A = 0x10000000
S = A + 0x180000
E = A + 0x200000


def q(n):
    return struct.pack("<Q", n)


class Codec:
    def __init__(self, file):
        u = self.u = Uc(UC_ARCH_X86, UC_MODE_64)
        dll = pefile.PE(str(file), fast_load=True)
        # Keep the PE image at its preferred base and give stack probes a synthetic Windows stack limit.
        u.mem_map(B, 0x5100000)
        for s in dll.sections[:3]:
            u.mem_write(B + s.VirtualAddress, s.get_data())
        dll.close()
        u.mem_map(A, 0x400000)
        u.reg_write(UC_X86_REG_GS_BASE, A + 0x1000)
        u.mem_write(A + 0x1010, q(S - 0x100000))

        def fail(u, access, address, size, value, ud):
            print(hex(u.reg_read(UC_X86_REG_RIP) - B), access, hex(address), size)
            return False

        u.hook_add(UC_HOOK_MEM_INVALID, fail)

    def run(self, a, stop, limit=8000000):
        u = self.u
        try:
            u.emu_start(a, stop, timeout=2500000, count=limit)
        except UcError:
            print("pc", hex(u.reg_read(UC_X86_REG_RIP) - B))
            raise
        if u.reg_read(UC_X86_REG_RIP) != stop:
            raise RuntimeError(hex(u.reg_read(UC_X86_REG_RIP) - B))

    def call(self, a, *args):
        u = self.u
        u.reg_write(UC_X86_REG_RSP, S - 8)
        u.mem_write(S - 8, q(A))
        for r, n in zip(
            [UC_X86_REG_RCX, UC_X86_REG_RDX, UC_X86_REG_R8, UC_X86_REG_R9], args
        ):
            u.reg_write(r, n)
        for i, n in enumerate(args[4:]):
            u.mem_write(S + 0x20 + i * 8, q(n))
        self.run(B + a, A)
        return u.reg_read(UC_X86_REG_EAX)


def check(condition, detail):
    if not condition:
        raise RuntimeError(detail)


PCM = A + 0x8000
OUT = A + 0xB000
STATE = A + 0x30000
META = A + 0x50000
STATS = A + 0x60000
FRAME = A + 0x70000
PACKET = A + 0x20000
F = S - 0x10000


def initialize_capture(c):
    """Follow Phoenix's two startup copies into the device and capture-thread settings."""
    u = c.u
    temp = A + 0x90000
    engine = A + 0xB0000
    local = A + 0xD0000
    u.reg_write(UC_X86_REG_RSP, F)
    u.reg_write(UC_X86_REG_RBP, FRAME)
    u.reg_write(UC_X86_REG_RBX, temp)
    c.run(B + 0x8E2B1D, B + 0x8E2B43)
    c.run(B + 0x8E2C44, B + 0x8E2C6A)
    check(
        u.mem_read(temp + 0x49E0, 16) == u.mem_read(temp + 0x2E60, 16),
        "Startup audio formats differ",
    )
    c.run(B + 0x8E2D33, B + 0x8E2D3A)
    u.reg_write(UC_X86_REG_RBX, local)
    u.reg_write(UC_X86_REG_RSI, engine)
    c.run(B + 0x10FD458, B + 0x10FD45F)
    c.run(B + 0x10FF851, B + 0x10FF858)
    c.run(B + 0x10FFD06, B + 0x10FFD1B)
    c.run(B + 0x10FFEFB, B + 0x10FFF14)
    # Select render, then record. The two formats are at adjacent indices.
    for index in (1, 0):
        u.reg_write(UC_X86_REG_RBX, index)
        c.run(B + 0x11061B4, B + 0x11061C9)
        c.run(B + 0x1106353, B + 0x110635E)
        rate, channels = struct.unpack("<I4xH", u.mem_read(F + 0x20, 10))
        check(
            rate == 48000 and (index == 0 or channels == 2),
            "Unexpected playback or sample rate",
        )
    # Capture worker receives the format through a queue. Emulate a single
    # uncontended enqueue/dequeue by using slot zero and no other threads.
    c.run(B + 0x11107D3, B + 0x11107DF)
    u.reg_write(UC_X86_REG_R8, F + 0x20)
    u.reg_write(UC_X86_REG_R9, META)
    u.reg_write(UC_X86_REG_R10, 0)
    c.run(B + 0x1621F96, B + 0x1621FC9)
    u.reg_write(UC_X86_REG_RDX, META)
    u.reg_write(UC_X86_REG_R8, 0)
    u.reg_write(UC_X86_REG_RBX, FRAME + 0xDAC)
    c.run(B + 0x1625F4E, B + 0x1625F5B)
    c.run(B + 0x1625FA0, B + 0x1625FAB)
    c.run(B + 0x1626039, B + 0x1626041)
    u.mem_write(FRAME + 0x28F0, q(STATE))
    u.reg_write(UC_X86_REG_R13, 0)
    c.run(B + 0x162620C, B + 0x162831F)
    check(
        u.mem_read(STATE + 0xA90, 8) == q(channels),
        "Device and capture thread disagree",
    )
    u.reg_write(UC_X86_REG_RSI, engine)
    c.run(B + 0x90AD80, B + 0x90ADB3)
    check(u.reg_read(UC_X86_REG_R12) == channels, "Capture chain request disagrees")
    return channels


def convert(c, channels, data):
    # Native Windows capture bridge, interleaved s16 input to normalized float.
    check(len(data) == 1920, "Expected 480 stereo s16 frames")
    c.u.mem_write(PCM, data)
    frames = c.call(
        0x137B6B0, 2, 2, channels, channels, PCM, 960, 0, OUT, 480 * channels
    )
    check(frames == 480, "Short capture")
    return bytes(c.u.mem_read(OUT, frames * channels * 4))


def check_input(c, expected):
    channels = initialize_capture(c)
    check(channels == expected, "Wrong initial channel count")
    pair = struct.pack("<hh", 8192, -4096)
    data = convert(c, channels, pair * 480)
    want = (0.25, -0.125) if expected == 2 else (0.0625,)
    check(
        data == struct.pack("<" + "f" * expected, *want) * 480,
        "Capture conversion failed",
    )
    print(f"Phoenix input, {channels} ch, first frame {want}")
    return channels


def detector_input(c, channels, samples, planes, rate=2, capacity=None):
    # Run Phoenix's real capture conversion up to the call to the speech processor.
    u = c.u
    for r, n in [
        (UC_X86_REG_RSP, S - 8),
        (UC_X86_REG_RCX, STATS),
        (UC_X86_REG_RDX, META),
        (UC_X86_REG_R8, PCM),
        (UC_X86_REG_R9, len(samples) // 4),
    ]:
        u.reg_write(r, n)
    count = planes * 160 * (rate + 1)
    u.mem_write(PCM, samples)
    u.mem_write(OUT - 16, b"\xcd" * (count * 4 + 32))
    u.mem_write(META, bytes(0x500))
    for offset, n in [
        (0x488, channels),
        (0x238, OUT),
        (0x240, count if capacity is None else capacity),
        (0x280, planes),
        (0x288, rate),
    ]:
        u.mem_write(META + offset, q(n))
    c.run(B + 0x12B9AF0, B + 0x12B9C76, 140000)
    check(
        u.reg_read(UC_X86_REG_R8) == META + 0x230
        and u.reg_read(UC_X86_REG_RDX) == META,
        "Analysis arguments changed",
    )
    check(
        u.mem_read(PCM, len(samples)) == samples,
        "Detector modified transmitted samples",
    )
    check(
        u.mem_read(OUT - 16, 16) == u.mem_read(OUT + count * 4, 16) == b"\xcd" * 16,
        "Analysis overrun",
    )
    return bytes(u.mem_read(OUT, count * 4))


def check_detector(original, revised):
    tone = [round(14000 * math.sin(2 * math.pi * 500 * i / 48000)) for i in range(480)]
    quiet = [0] * 480
    inverse = [-v for v in tone]
    lower = [v // 2 for v in tone]
    impulse = [30000] + [0] * 479
    for label, left, right, stronger in [
        ("right only", quiet, tone, tone),
        ("left only", tone, quiet, tone),
        ("silence", quiet, quiet, quiet),
        ("inverted", tone, inverse, tone),
        ("different levels", lower, inverse, inverse),
        ("short peak", tone, impulse, tone),
    ]:
        pcm = b"".join(struct.pack("<hh", l, r) for l, r in zip(left, right))
        raw = convert(revised, 2, pcm)
        for rate in (0, 1, 2):
            n = 160 * (rate + 1)

            def plane(data):
                return struct.pack(f"<{n}f", *data[:n])

            old = detector_input(original, 2, raw, 2, rate)
            new = detector_input(revised, 2, raw, 2, rate)
            check(
                old == plane(left) + plane(right), f"Unexpected reference for {label}"
            )
            check(new == plane(stronger) * 2, f"Wrong detector input for {label}")
        for planes, capacity in ((1, 480), (2, 959)):
            check(
                detector_input(original, 2, raw, planes, 2, capacity)
                == detector_input(revised, 2, raw, planes, 2, capacity),
                "Changed fallback on small analysis buffer",
            )
    print(
        "Detector input symmetric for isolated L/R. Silence, phase inversion, levels, peaks and output PCM verified."
    )
    import random

    rng = random.Random(137)
    edge = [
        0.0,
        -0.0,
        1.0,
        -1.0,
        0.5 / 32768,
        -0.5 / 32768,
        2.0,
        -2.0,
        math.inf,
        -math.inf,
        math.nan,
    ]
    for channels in (1, 3):
        for rate in (0, 1, 2):
            values = edge + [
                rng.uniform(-1.1, 1.1) for _ in range(480 * channels - len(edge))
            ]
            raw = struct.pack(f"<{len(values)}f", *values)
            check(
                detector_input(original, channels, raw, channels, rate)
                == detector_input(revised, channels, raw, channels, rate),
                "Changed non-stereo detector conversion",
            )
    print(
        "Non-stereo detector conversion matches original including clipping and invalid floats."
    )


def analyze(c, channels, samples, processed=True, retain=True):
    # Feed a successful analysis with synthetic metadata to the result handler.
    # The original image and non-stereo cases stop before the normal writeback.
    u = c.u
    for r, n in [(UC_X86_REG_RSP, F), (UC_X86_REG_RDI, META), (UC_X86_REG_R13, PCM)]:
        u.reg_write(r, n)
    u.mem_write(PCM, samples)
    u.mem_write(F, bytes(0x900))
    u.mem_write(F + 0x180, bytes(range(128)))
    u.mem_write(F + 0x80, q(channels) + q(STATS))
    u.mem_write(F + 0xE0, q(META))
    u.mem_write(META + 0x290, q(1))
    u.mem_write(META + 0x490, q(META + 0x1000 if processed else 0))
    u.mem_write(META + 0x49A, b"\x00")
    if not retain:
        c.run(B + 0x12B9D38, B + 0x12B9DF4, 100)
        regs = (
            UC_X86_REG_RAX,
            UC_X86_REG_RBX,
            UC_X86_REG_RCX,
            UC_X86_REG_RDX,
            UC_X86_REG_RSI,
            UC_X86_REG_R12,
            UC_X86_REG_XMM6,
            UC_X86_REG_XMM7,
            UC_X86_REG_XMM8,
            UC_X86_REG_EFLAGS,
        )
        return bytes(u.mem_read(F, 0x180)), [u.reg_read(r) for r in regs]
    c.run(B + 0x12B9D38, B + 0x12B9CD5, 150)
    check(u.mem_read(STATS, 4) == bytes(4), "APM status changed")
    check(
        u.mem_read(STATS + 0x14, 20) == bytes(range(0x68, 0x7C)),
        "Capture metadata lost",
    )
    check(u.mem_read(STATS + 0x31, 1) == bytes([0x65]), "Activity flag changed")
    check(u.mem_read(PCM, len(samples)) == samples, "Stereo frame changed")


def route(c, samples, silent):
    # Run the capture-to-encoder channel conversion and silence branches.
    u = c.u
    channels = c.input_channels
    values = struct.unpack("<960f", samples)
    samples = convert(
        c, channels, struct.pack("<960h", *(round(v * 32768) for v in values))
    )
    analyze(c, channels, samples)
    for r, n in [
        (UC_X86_REG_RBP, FRAME),
        (UC_X86_REG_RSP, F),
        (UC_X86_REG_R15, 2),
        (UC_X86_REG_RDI, int(not silent)),
    ]:
        u.reg_write(r, n)
    for off, n in [(0x2850, channels), (0x28D0, len(samples) // 4), (0x28F0, STATE)]:
        u.mem_write(FRAME + off, q(n))
    for off, n in [
        (0x48, PCM),
        (0x50, 960),
        (0x78, OUT),
        (0x80, 1920),
        (0xAB0, 0),
        (0xA28, META),
    ]:
        u.mem_write(STATE + off, q(n))
    u.mem_write(META + 0x236, b"\x01")
    u.mem_write(STATE + 0xC20, b"\x01")
    u.mem_write(OUT, b"\xff" * 3840)
    c.run(B + 0x162D03C, B + (0x162D275 if silent else 0x162D182), 5000)
    result = bytes(u.mem_read(OUT, 3840))
    check(
        result == (bytes(3840) if silent else samples),
        "Unexpected PCM in encoder buffer",
    )
    return result


def test(c):
    opus = ct.CDLL(
        str(
            Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
            / "Audacity"
            / "opus.dll"
        )
    )
    opus.opus_decoder_create.restype = ct.c_void_p
    opus.opus_decode_float.argtypes = [
        ct.c_void_p,
        ct.c_char_p,
        ct.c_int,
        ct.POINTER(ct.c_float),
        ct.c_int,
        ct.c_int,
    ]
    opus.opus_decoder_destroy.argtypes = [ct.c_void_p]
    check(0 < c.call(0x2EC27B0, 0, 48000, 2, 2049) < 0x100000, "Invalid encoder size")
    for channels in (1, 2):
        check(c.call(0x2EC27B0, E, 48000, channels, 2049) == 0, "Opus setup failed")
        check(
            c.call(0x2EC2B90, E, 4023, OUT) == 0
            and c.u.mem_read(OUT, 4) == struct.pack("<I", channels),
            "Opus channel policy mismatch",
        )
    for mode in ("left", "right", "split", "gate"):
        check(c.call(0x2EC27B0, E, 48000, 2, 2049) == 0, "Opus init")
        check(c.call(0x2EC2B90, E, 4002, 64000) == 0, "Bitrate")
        err = ct.c_int()
        decoder = opus.opus_decoder_create(48000, 2, ct.byref(err))
        check(decoder and not err.value, "Decoder init")
        output = []
        try:
            for n in range(6):
                frames = []
                for part in (0, 1):
                    t = 960 * n + 480 * part
                    values = [
                        v
                        for i in range(t, t + 480)
                        for v in (
                            0
                            if mode == "right"
                            else 0.32 * math.sin(2 * math.pi * 600 * i / 48000),
                            0
                            if mode == "left"
                            else 0.32 * math.sin(2 * math.pi * 1500 * i / 48000),
                        )
                    ]
                    frames.append(
                        route(c, struct.pack("<960f", *values), mode == "gate")
                    )
                c.u.mem_write(PCM, b"".join(frames))
                size = c.call(0x2EC2AE0, E, PCM, 960, PACKET, 1275)
                check(0 < size <= 1275, "Encode failed")
                packet = bytes(c.u.mem_read(PACKET, size))
                check(packet[0] & 4, "Opus emitted a mono packet")
                buf = (ct.c_float * 1920)()
                check(
                    opus.opus_decode_float(decoder, packet, size, buf, 960, 0) == 960,
                    "Decode failed",
                )
                if n >= 2:
                    output.extend(buf)
        finally:
            opus.opus_decoder_destroy(decoder)

        def amplitude(chan, freq, samples=output):
            data = samples[chan::2]
            return (
                2
                * math.hypot(
                    *(
                        sum(
                            x * fn(i * 2 * math.pi * freq / 48000)
                            for i, x in enumerate(data)
                        )
                        for fn in (math.sin, math.cos)
                    )
                )
                / len(data)
            )

        if mode == "gate":
            check(max(map(abs, output)) < 0.0001, "Non-silent gated packet")
            print("Gate: silent after decoding")
        else:
            for side, freq in [(0, 600), (1, 1500)]:
                if (side == 0 and mode == "right") or (side == 1 and mode == "left"):
                    continue
                wanted = amplitude(side, freq)
                leak = amplitude(1 - side, freq)
                db = 20 * math.log10(max(wanted, 1e-10) / max(leak, 1e-10))
                print(
                    f"{mode}, {freq} Hz, separation {min(db, 120):.1f} dB (display capped at 120)"
                )
                check(wanted > 0.1 and db > 20, "Stereo separation failed")


if __name__ == "__main__":
    base = (
        Path(os.environ["LOCALAPPDATA"])
        / "Discord/phoenix-2.0.101989/discord_media_core.dll"
    )
    build = ROOT / "dist/phoenix-2.0.101989/discord_media_core.dll"
    for file, digest in [
        (base, "c824286d137b1337ef6012f5834d6629ceb762d4e3f1ffe3fdc4bdc910d559ef"),
        (build, "f77f6fdcb9f8d71839d1406a7f8e081977be294e0b91b6899c43e242adfac32a"),
    ]:
        check(
            hashlib.sha256(file.read_bytes()).hexdigest() == digest,
            "Unexpected Phoenix image",
        )
    original = Codec(base)
    revised = Codec(build)
    for channels in (1, 3):
        for processed in (False, True):
            params = (channels, bytes(channels * 1920), processed, False)
            check(
                analyze(original, *params) == analyze(revised, *params),
                "Non-stereo behavior changed",
            )
    print("Original fallback and status data preserved for 1- and 3-channel inputs")
    check_input(original, 1)
    revised.input_channels = check_input(revised, 2)
    check_detector(original, revised)
    test(revised)
