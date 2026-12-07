"""Run Mem0 outside the LiveKit environment to isolate provider dependencies."""
import asyncio
import json
import os
from pathlib import Path


async def request(action, topic, value=""):
    python = Path(os.environ["LOCALAPPDATA"]) / "DOT/mem0-runtime/Scripts/python.exe"
    proc = await asyncio.create_subprocess_exec(
        str(python), str(Path(__file__).with_name("personal_memory.py")),
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        creationflags=0x08000000,
    )
    try:
        output, _ = await asyncio.wait_for(proc.communicate(
            json.dumps([action, topic, value]).encode()), timeout=40)
    finally:
        if proc.returncode is None:
            proc.kill()
            await proc.wait()
    if proc.returncode:
        raise RuntimeError("Personal memory worker unavailable")
    return json.loads(output.splitlines()[-1])
