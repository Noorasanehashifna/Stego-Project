"""Extract a hidden text message from a PNG image using LSB steganography."""

import argparse
import io
import struct
from pathlib import Path

import numpy as np
from PIL import Image

MAGIC = b"STEG"
HEADER_BYTES = len(MAGIC) + 4


def decode_image_bytes(img: Image.Image) -> bytes:
    """Extract raw payload bytes hidden in the LSBs of a PIL Image."""
    target_mode = "RGBA" if "A" in img.getbands() else "RGB"
    rgb_img = img.convert(target_mode)
    arr = np.array(rgb_img, dtype=np.uint8)

    flat = arr.reshape(-1)
    header_bits_count = HEADER_BYTES * 8
    if flat.size < header_bits_count:
        raise ValueError("Image is too small to contain a valid steganography header.")

    header_bits = flat[:header_bits_count] & np.uint8(1)
    header = np.packbits(header_bits).tobytes()

    if header[: len(MAGIC)] != MAGIC:
        raise ValueError("No hidden message found (invalid steganography header).")

    (msg_len,) = struct.unpack(">I", header[len(MAGIC) :])
    total_bits = (HEADER_BYTES + msg_len) * 8
    if total_bits > flat.size:
        raise ValueError("Corrupted header: declared message length exceeds image size.")

    msg_bits = flat[header_bits_count:total_bits] & np.uint8(1)
    return np.packbits(msg_bits).tobytes()


def decode_image(img: Image.Image) -> str:
    """Extract and decode a UTF-8 text message hidden in the LSBs of a PIL Image."""
    return decode_image_bytes(img).decode("utf-8")


def decode_raw_bytes(image_bytes: bytes) -> bytes:
    """Extract raw hidden payload bytes from PNG image bytes."""
    with Image.open(io.BytesIO(image_bytes)) as img:
        if img.format != "PNG":
            raise ValueError(f"Expected a PNG image, got {img.format or 'unknown'}.")
        return decode_image_bytes(img)


def decode_bytes(image_bytes: bytes) -> str:
    """Extract and decode a hidden UTF-8 text message from PNG image bytes."""
    return decode_raw_bytes(image_bytes).decode("utf-8")


def decode_message(image_path: Path) -> str:
    """Extract and decode a UTF-8 text message hidden in the LSBs of a PNG file."""
    with Image.open(image_path) as img:
        return decode_image(img)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Reveal a secret text message hidden in a PNG image."
    )
    parser.add_argument(
        "image",
        nargs="?",
        type=Path,
        default=Path("secret.png"),
        help="Path to the stego PNG image (default: secret.png).",
    )
    args = parser.parse_args()

    message = decode_message(args.image)
    print(message)


if __name__ == "__main__":
    main()
