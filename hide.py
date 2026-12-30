"""Hide a secret text message inside a PNG image using LSB steganography."""

import argparse
import io
import struct
from pathlib import Path

import numpy as np
from PIL import Image

MAGIC = b"STEG"


def encode_image_bytes(img: Image.Image, payload_bytes: bytes) -> Image.Image:
    """Embed raw payload bytes into the LSBs of a PIL Image and return a new Image."""
    target_mode = "RGBA" if "A" in img.getbands() else "RGB"
    rgb_img = img.convert(target_mode)
    arr = np.array(rgb_img, dtype=np.uint8)

    header = MAGIC + struct.pack(">I", len(payload_bytes))
    full_bytes = np.frombuffer(header + payload_bytes, dtype=np.uint8)
    bits = np.unpackbits(full_bytes)

    flat = arr.reshape(-1)
    if bits.size > flat.size:
        max_bytes = (flat.size // 8) - len(header)
        raise ValueError(
            f"Payload too large ({len(payload_bytes)} bytes) for image capacity "
            f"(max {max(0, max_bytes)} bytes)."
        )

    flat[: bits.size] = (flat[: bits.size] & np.uint8(0xFE)) | bits
    return Image.fromarray(flat.reshape(arr.shape), mode=target_mode)


def encode_image(img: Image.Image, message: str) -> Image.Image:
    """Embed a UTF-8 text message into the LSBs of a PIL Image and return a new Image."""
    return encode_image_bytes(img, message.encode("utf-8"))


def encode_raw_bytes(image_bytes: bytes, payload_bytes: bytes) -> bytes:
    """Embed raw payload bytes into PNG image bytes and return output PNG bytes."""
    with Image.open(io.BytesIO(image_bytes)) as img:
        if img.format != "PNG":
            raise ValueError(f"Expected a PNG image, got {img.format or 'unknown'}.")
        stego_img = encode_image_bytes(img, payload_bytes)

    out_buf = io.BytesIO()
    stego_img.save(out_buf, format="PNG")
    return out_buf.getvalue()


def encode_bytes(image_bytes: bytes, message: str) -> bytes:
    """Embed a UTF-8 text message into PNG image bytes and return output PNG bytes."""
    return encode_raw_bytes(image_bytes, message.encode("utf-8"))


def encode_message(image_path: Path, message: str, output_path: Path) -> None:
    """Embed a UTF-8 text message into the LSBs of an image file and save as PNG."""
    with Image.open(image_path) as img:
        stego_img = encode_image(img, message)
    stego_img.save(output_path, format="PNG")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Hide a secret text message in a PNG image using LSB steganography."
    )
    parser.add_argument("image", type=Path, help="Path to the input PNG image.")
    parser.add_argument("message", type=str, help="Secret text message to hide.")
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=Path("secret.png"),
        help="Path for the output PNG image (default: secret.png).",
    )
    args = parser.parse_args()

    encode_message(args.image, args.message, args.output)
    print(f"Message hidden successfully in {args.output}")


if __name__ == "__main__":
    main()
