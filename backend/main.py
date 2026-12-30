"""FastAPI backend exposing LSB steganography, encryption, and forensic endpoints."""

import io
import os
import struct
import sys
from pathlib import Path
from typing import Any

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from PIL import Image, UnidentifiedImageError

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import detect  # noqa: E402
import hide  # noqa: E402
import reveal  # noqa: E402

ENC_MAGIC = b"ENC1:"
SALT_LEN = 16
NONCE_LEN = 12
PBKDF2_ITERATIONS = 200_000
GCM_TAG_LEN = 16

app = FastAPI(title="Steganography API", version="1.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


def _derive_key(password: str, salt: bytes) -> bytes:
    """Derive a 32-byte AES-256 key from a password and 16-byte salt via PBKDF2-HMAC-SHA256."""
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        iterations=PBKDF2_ITERATIONS,
    )
    return kdf.derive(password.encode("utf-8"))


def _encrypt_payload(message: str, password: str) -> bytes:
    """Encrypt UTF-8 message using AES-256-GCM and prepend ENC1: + salt + nonce."""
    salt = os.urandom(SALT_LEN)
    nonce = os.urandom(NONCE_LEN)
    key = _derive_key(password, salt)
    ciphertext = AESGCM(key).encrypt(nonce, message.encode("utf-8"), None)
    return ENC_MAGIC + salt + nonce + ciphertext


def _decrypt_payload(payload: bytes, password: str) -> str:
    """Decrypt an ENC1:-prefixed AES-256-GCM payload using the supplied password."""
    min_len = len(ENC_MAGIC) + SALT_LEN + NONCE_LEN + GCM_TAG_LEN
    if len(payload) < min_len:
        raise ValueError("Incorrect password or corrupted payload")

    offset = len(ENC_MAGIC)
    salt = payload[offset : offset + SALT_LEN]
    nonce = payload[offset + SALT_LEN : offset + SALT_LEN + NONCE_LEN]
    ciphertext = payload[offset + SALT_LEN + NONCE_LEN :]

    try:
        key = _derive_key(password, salt)
        plaintext = AESGCM(key).decrypt(nonce, ciphertext, None)
        return plaintext.decode("utf-8")
    except (InvalidTag, UnicodeDecodeError, ValueError) as exc:
        raise ValueError("Incorrect password or corrupted payload") from exc


async def _read_upload_bytes(file: UploadFile) -> bytes:
    """Read uploaded file bytes and ensure the payload is non-empty."""
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    return data


@app.post("/api/analyze")
async def analyze_image(file: UploadFile = File(...)) -> dict[str, Any]:
    """Analyze a PNG or JPEG image for metadata, EOF data, strings, bit planes, Chi-Square, and LSB text."""
    raw_bytes = await _read_upload_bytes(file)

    try:
        analysis = detect.analyze_bytes(raw_bytes)
    except (UnidentifiedImageError, ValueError, OSError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        payload = reveal.decode_raw_bytes(raw_bytes)
        if payload.startswith(ENC_MAGIC):
            lsb_extraction: dict[str, Any] = {
                "found": True,
                "encrypted": True,
                "message": None,
                "error": "Encrypted payload (ENC1:) detected. Password required to decrypt.",
            }
        else:
            lsb_extraction = {
                "found": True,
                "encrypted": False,
                "message": payload.decode("utf-8"),
                "error": None,
            }
    except (ValueError, UnicodeDecodeError) as exc:
        lsb_extraction = {
            "found": False,
            "encrypted": False,
            "message": None,
            "error": str(exc),
        }

    return {
        "filename": file.filename,
        **analysis,
        "lsb_extraction": lsb_extraction,
    }


@app.post("/api/encode")
async def encode_image(
    file: UploadFile = File(...),
    message: str = Form(...),
    password: str | None = Form(default=None),
) -> Response:
    """Embed a secret message (optionally AES-256-GCM encrypted) into an uploaded PNG image."""
    raw_bytes = await _read_upload_bytes(file)

    try:
        if password:
            payload = _encrypt_payload(message, password)
            stego_bytes = hide.encode_raw_bytes(raw_bytes, payload)
        else:
            stego_bytes = hide.encode_bytes(raw_bytes, message)
    except (UnidentifiedImageError, ValueError, OSError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return Response(
        content=stego_bytes,
        media_type="image/png",
        headers={"Content-Disposition": 'attachment; filename="secret.png"'},
    )


@app.post("/api/encode-file")
async def encode_file_eof(
    file: UploadFile = File(...),
    secret_file: UploadFile = File(...),
) -> Response:
    """Append a secret file after a PNG or JPEG image's EOF marker (EOFSTEGO1:)."""
    cover_bytes = await _read_upload_bytes(file)
    secret_bytes = await _read_upload_bytes(secret_file)

    try:
        with Image.open(io.BytesIO(cover_bytes)) as img:
            img_format = img.format
    except (UnidentifiedImageError, ValueError, OSError) as exc:
        raise HTTPException(status_code=400, detail=f"Invalid cover image: {exc}") from exc

    if img_format not in ("PNG", "JPEG"):
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported cover image format {img_format!r}. Expected PNG or JPEG.",
        )

    _, eof_offset = detect.find_eof_offset(cover_bytes)
    if eof_offset is None:
        raise HTTPException(
            status_code=400,
            detail="Could not locate a valid PNG IEND or JPEG FF D9 end-of-file marker.",
        )

    safe_secret_name = Path(secret_file.filename or "hidden.bin").name.strip() or "hidden.bin"
    fname_bytes = safe_secret_name.encode("utf-8")
    if len(fname_bytes) > 65535:
        raise HTTPException(status_code=400, detail="Secret filename is too long.")

    eof_payload = (
        detect.EOF_STEGO_MAGIC
        + struct.pack(">H", len(fname_bytes))
        + fname_bytes
        + secret_bytes
    )
    combined_bytes = cover_bytes[:eof_offset] + eof_payload

    ext = "png" if img_format == "PNG" else "jpg"
    raw_stem = Path(file.filename or "secret").stem
    safe_stem = "".join(ch for ch in raw_stem if ch.isalnum() or ch in ("-", "_")) or "secret"
    download_name = f"{safe_stem}_eof.{ext}"
    media_type = "image/png" if img_format == "PNG" else "image/jpeg"

    return Response(
        content=combined_bytes,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{download_name}"'},
    )


@app.post("/api/decode")
async def decode_image(
    file: UploadFile = File(...),
    password: str | None = Form(default=None),
) -> dict[str, str]:
    """Extract (and decrypt if ENC1:-protected) a hidden LSB message from an uploaded PNG image."""
    raw_bytes = await _read_upload_bytes(file)

    try:
        payload = reveal.decode_raw_bytes(raw_bytes)
        if payload.startswith(ENC_MAGIC):
            if not password:
                raise HTTPException(
                    status_code=400,
                    detail="Password is required to decrypt this hidden message.",
                )
            message = _decrypt_payload(payload, password)
        else:
            message = payload.decode("utf-8")
    except HTTPException:
        raise
    except (UnidentifiedImageError, ValueError, UnicodeDecodeError, OSError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {"message": message}
