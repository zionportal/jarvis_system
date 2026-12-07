"""Jupiter-side access to Pantheon's existing Google Cloud Storage connector."""
import importlib.util
import os
from pathlib import Path


def connect():
    """Open the Vault client using the existing Accounts credential source."""
    desktop = Path(__file__).resolve().parents[2]
    pantheon = Path(os.environ.get("PANTHEON_ROOT", desktop / "Pantheon"))
    source = pantheon / "Vault/Python Tools/google_cloud_storage/gcs.py"
    spec = importlib.util.spec_from_file_location("pantheon_vault_gcs", source)
    client = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(client)
    return client.Storage(client.DEFAULT_ENV)


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Check Jupiter's signed GCS access to a bucket.")
    parser.add_argument("bucket")
    args = parser.parse_args()
    connect().objects(args.bucket, limit=1)
    print(f"Google Cloud Storage connected: {args.bucket}")
