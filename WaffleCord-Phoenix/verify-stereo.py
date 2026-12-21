"""Bounded offline tests of the Phoenix SetCodecs and Opus setup instructions."""
import hashlib
import os
from pathlib import Path
import struct
import sys

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "work/python"))
import pefile
from unicorn import Uc, UC_ARCH_X86, UC_MODE_64
from unicorn.x86_const import (
    UC_X86_REG_RSP as SP, UC_X86_REG_RBP as BP, UC_X86_REG_R8 as R8,
    UC_X86_REG_RCX as CX, UC_X86_REG_RDX as DX, UC_X86_REG_RIP as IP,
    UC_X86_REG_RAX as AX,
)

DLL = Path("phoenix-2.0.101989/discord_media_core.dll")
BASE = Path(os.environ["LOCALAPPDATA"]) / "Discord" / DLL
BUILD = ROOT / "dist" / DLL


def check(condition, detail):
    if not condition:
        raise RuntimeError(detail)


def test(data, stereo, requested):
    cpu = Uc(UC_ARCH_X86, UC_MODE_64)
    pe = pefile.PE(data=data, fast_load=True)
    for page in [0xb46000, 0xb48000, 0xb49000, 0xb23000, 0xbba000, 0xa89000,
                 0x1959000, 0x390d000, 0x36df000, 0x36e7000, 0x3767000]:
        offset = pe.get_offset_from_rva(page)
        cpu.mem_map(page, 4096)
        cpu.mem_write(page, data[offset:offset + 4096])

    def run(start, end):
        cpu.emu_start(start, end, timeout=200000, count=200)
        check(cpu.reg_read(IP) == end, f"Unexpected stop at {cpu.reg_read(IP):x}")

    # Synthetic input, connection and scratch space only. No account or sound device.
    cpu.mem_map(0x10000, 0x50000)
    msg, frame, state, stack, name = 0x10103, 0x20000, 0x30000, 0x50000, 0x18000
    record = bytearray(range(96))
    struct.pack_into("<QQ", record, 8, name, 4)
    record[0x58] = requested
    cpu.mem_write(name, b"opus")
    cpu.mem_write(msg + 8, bytes(record))
    cpu.reg_write(BP, frame)
    cpu.reg_write(SP, stack)
    cpu.reg_write(R8, msg)
    run(0xb46a09, 0xb46a59)
    check(cpu.mem_read(msg + 8, 96) == record, "Input was altered")
    expected = int(stereo or requested)
    record[0x58] = expected
    check(cpu.mem_read(frame + 0x8c0, 96) == record, "Unexpected codec record")

    # Skip unrelated logging, video setup, allocations and connection logic.
    cpu.reg_write(AX, state)
    run(0xb48fd6, 0xb48fea)
    cpu.reg_write(R8, state)
    run(0xb490f0, 0xb490fe)
    check(cpu.mem_read(state + 0x64c8, 1)[0] == expected, "Cached stereo flag")
    cpu.mem_write(state + 0x6470, bytes(record[:0x58]))
    cpu.reg_write(CX, state)
    cpu.reg_write(DX, 0x40000)
    cpu.reg_write(R8, 0xbba5e0)
    run(0xb23430, 0xb2351b)
    check(cpu.mem_read(cpu.reg_read(SP) + 32, 1)[0] == expected, "Factory argument")

    # Test the matching Opus factory with that call frame. The live engine chooses
    # the factory dynamically. Stop immediately before opus_encoder_create.
    cpu.reg_write(SP, cpu.reg_read(SP) - 8)
    run(0xbba5e0, 0x1959750)
    rate, channels = cpu.reg_read(CX), cpu.reg_read(DX)
    check((rate, channels) == (48000, 1 + expected), f"Unexpected {rate} Hz, {channels} ch")
    print(f"{'WaffleCord' if stereo else 'Original'} request={requested+1} -> {rate} Hz, {channels} ch")


for file, stereo, digest in [
    (BASE, False, "c824286d137b1337ef6012f5834d6629ceb762d4e3f1ffe3fdc4bdc910d559ef"),
    (BUILD, True, "f77f6fdcb9f8d71839d1406a7f8e081977be294e0b91b6899c43e242adfac32a"),
]:
    data = file.read_bytes()
    check(hashlib.sha256(data).hexdigest() == digest, "Unexpected Phoenix version")
    for request in (0, 1):
        test(data, stereo, request)
