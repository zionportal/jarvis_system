"""Offline Android 8+ APK build. Requires JDK 17 and Android SDK 35."""
from pathlib import Path
import os
import subprocess
import tempfile
import zipfile


ROOT = Path(__file__).resolve().parent
SDK = Path(os.environ["ANDROID_HOME"])
TOOLS = SDK / "build-tools" / "35.0.0"
ANDROID = SDK / "platforms" / "android-35" / "android.jar"
KEYSTORE = Path(os.environ["AVA_DISPLAY_STORE"])
APK = ROOT / "build" / "Ava-Display.apk"


def run(*args):
    subprocess.run([str(x) for x in args], check=True, cwd=ROOT)


def build():
    if not ANDROID.is_file() or not KEYSTORE.is_file() or not os.environ.get("AVA_DISPLAY_PASS"):
        raise SystemExit("Set ANDROID_HOME, AVA_DISPLAY_STORE and AVA_DISPLAY_PASS first.")
    APK.parent.mkdir(exist_ok=True)
    ext = ".exe" if os.name == "nt" else ""
    aapt = TOOLS / ("aapt2" + ext)
    align = TOOLS / ("zipalign" + ext)
    signer = TOOLS / "lib" / "apksigner.jar"
    with tempfile.TemporaryDirectory(dir=APK.parent) as work:
        tmp = Path(work)
        classes = tmp / "classes"
        classes.mkdir()
        generated = tmp / "generated"
        generated.mkdir()
        raw = tmp / "raw.apk"
        aligned = tmp / "aligned.apk"
        signed = tmp / "verified.apk"
        run(aapt, "compile", "--dir", "res", "-o", tmp / "res.zip")
        run(aapt, "link", "-I", ANDROID, "--manifest", "AndroidManifest.xml",
            "--java", generated, "-o", raw, tmp / "res.zip")
        run("javac", "--release", "8", "-encoding", "UTF-8", "-classpath", ANDROID,
            "-d", classes, *sorted(generated.rglob("*.java")), *sorted((ROOT / "src").rglob("*.java")))
        run("java", "-Xmx512m", "-cp", TOOLS / "lib" / "d8.jar", "com.android.tools.r8.D8",
            "--release", "--min-api", "26", "--lib", ANDROID, "--output", tmp,
            *sorted(classes.rglob("*.class")))
        with zipfile.ZipFile(raw, "a") as archive:
            archive.write(tmp / "classes.dex", "classes.dex")
        run(align, "-f", "4", raw, aligned)
        run("java", "-jar", signer, "sign", "--ks", KEYSTORE, "--ks-key-alias", "ava-display",
            "--ks-pass", "env:AVA_DISPLAY_PASS", "--v4-signing-enabled", "false",
            "--out", signed, aligned)
        run("java", "-jar", signer, "verify", "--verbose", signed)
        run(align, "-c", "4", signed)
        run(aapt, "dump", "badging", signed)
        signed.replace(APK)
    print("Verified", APK.name, APK.stat().st_size, "bytes")


if __name__ == "__main__":
    build()
