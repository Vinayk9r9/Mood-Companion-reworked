"""Explicit, checksum-verified downloads for optional local emotion models."""
import argparse
import hashlib
import tempfile
from pathlib import Path
from urllib.request import urlopen

DIRECTORY = Path(__file__).resolve().parent / "models" / "signals"
TEXT = "onnx-community/emotion-english-distilroberta-base-ONNX/resolve/f4407dc20b99ae081ab2e4f089595e70c1609f59/"
VOICE = "smkrv/speech-emotion-classification-onnx/resolve/5e6da6730a4add4cb8f4997b902df89c7d38c4e9/fp32/"
FILES = {
    "text.onnx": (TEXT+"onnx/model_quantized.onnx", 82749526, "bb7779bc1a2c8019e52446219c00ac183432298578bb240ac241653559be16a4"),
    "tokenizer.json": (TEXT+"tokenizer.json", 2108912, "4638eb0eae8b1e4dfd58155f9b2a798253ef06da7776a76d295e5c033f429f5a"),
    "voice.onnx": (VOICE+"onnx/model_quantized.onnx", 95389059, "3217e95e4b28d53913fbe94cd9650b520f8e7ecf2bd643b9e45fc5b8b93b8aab"),
}


def valid(path, name):
    _, size, expected = FILES[name]
    if not path.is_file() or path.stat().st_size != size:
        return False
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest() == expected


def install(name):
    relative, size, _ = FILES[name]
    path = DIRECTORY/name
    if valid(path, name):
        print("Verified", name)
        return
    DIRECTORY.mkdir(exist_ok=True, parents=True)
    print(f"Downloading {name} ({size/1e6:.1f} MB) from Hugging Face ...", flush=True)
    with tempfile.TemporaryDirectory(dir=DIRECTORY) as staging:
        partial = Path(staging)/name
        with urlopen("https://huggingface.co/"+relative, timeout=120) as response, partial.open("wb") as target:
            while chunk := response.read(1024*1024):
                if target.tell()+len(chunk) > size:
                    raise ValueError(f"Unexpected size for {name}")
                target.write(chunk)
        if not valid(partial, name):
            raise ValueError(f"Verification failed for {name}. No model was replaced.")
        partial.replace(path)
    print("Verified", name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("models", choices=("text","voice","both"))
    args = parser.parse_args()
    for name in FILES:
        if args.models == "both" or args.models == ("voice" if name=="voice.onnx" else "text"):
            try:
                install(name)
            except (OSError, ValueError) as exc:
                raise SystemExit(f"Setup failed for {name}: {exc}. Retry this command to resume.") from exc
