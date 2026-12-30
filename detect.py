"""Inspect a PNG or JPEG image for potential hidden steganographic data."""

import argparse
import base64
import io
import re
import struct
from pathlib import Path
from typing import Any

import numpy as np
from PIL import ExifTags, Image
from scipy.stats import chi2

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
JPEG_SOI = b"\xff\xd8"
JPEG_EOI = b"\xff\xd9"
EOF_STEGO_MAGIC = b"EOFSTEGO1:"


def _json_safe_value(value: Any) -> Any:
    """Convert Pillow metadata values into JSON-serializable representations."""
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    if isinstance(value, (list, tuple)):
        return [_json_safe_value(v) for v in value]
    if isinstance(value, dict):
        return {str(k): _json_safe_value(v) for k, v in value.items()}
    return repr(value)


def collect_metadata(img: Image.Image) -> list[dict[str, Any]]:
    """Collect EXIF tags, PNG text chunks, comments, and other image metadata."""
    entries: list[dict[str, Any]] = []

    if img.info:
        for key, value in img.info.items():
            if key == "exif":
                continue
            if isinstance(value, bytes):
                if key == "comment":
                    entries.append(
                        {
                            "source": "info",
                            "key": key,
                            "value": value.decode("utf-8", errors="replace"),
                        }
                    )
                else:
                    entries.append(
                        {
                            "source": "info",
                            "key": key,
                            "value": f"<{len(value)} bytes>",
                            "byte_length": len(value),
                        }
                    )
            else:
                entries.append(
                    {"source": "info", "key": key, "value": _json_safe_value(value)}
                )

    text_chunks = getattr(img, "text", None)
    if text_chunks:
        for key, value in text_chunks.items():
            if key not in img.info:
                entries.append(
                    {"source": "png-text", "key": key, "value": _json_safe_value(value)}
                )

    exif = img.getexif()
    if exif:
        for tag_id, value in exif.items():
            tag_name = ExifTags.TAGS.get(tag_id, f"Tag-{tag_id}")
            entries.append(
                {"source": "exif", "key": tag_name, "value": _json_safe_value(value)}
            )

        for ifd_enum in (ExifTags.IFD.Exif, ExifTags.IFD.GPSInfo):
            try:
                sub_ifd = exif.get_ifd(ifd_enum)
            except KeyError:
                continue
            tag_map = (
                ExifTags.GPSTAGS if ifd_enum == ExifTags.IFD.GPSInfo else ExifTags.TAGS
            )
            for tag_id, value in sub_ifd.items():
                tag_name = tag_map.get(tag_id, f"Tag-{tag_id}")
                entries.append(
                    {
                        "source": f"exif:{ifd_enum.name}",
                        "key": tag_name,
                        "value": _json_safe_value(value),
                    }
                )

    return entries


def inspect_metadata(img: Image.Image) -> None:
    """Print EXIF tags, PNG text chunks, comments, and other image metadata."""
    print("=== EXIF & Metadata Tags ===")
    entries = collect_metadata(img)
    if not entries:
        print("  None found.")
        return

    for entry in entries:
        print(f"  [{entry['source']}] {entry['key']}: {entry['value']!r}")


def _find_png_eof(data: bytes) -> int | None:
    """Return byte offset right after the PNG IEND chunk, or None if invalid."""
    if not data.startswith(PNG_SIGNATURE):
        return None
    pos = len(PNG_SIGNATURE)
    while pos + 12 <= len(data):
        (length,) = struct.unpack(">I", data[pos : pos + 4])
        chunk_type = data[pos + 4 : pos + 8]
        next_pos = pos + 12 + length
        if next_pos > len(data):
            return None
        if chunk_type == b"IEND":
            return next_pos
        pos = next_pos
    return None


def _find_jpeg_eof(data: bytes) -> int | None:
    """Return byte offset right after the JPEG EOI (FF D9) marker."""
    if not data.startswith(JPEG_SOI):
        return None

    pos = 2
    n = len(data)
    while pos + 1 < n:
        if data[pos] != 0xFF:
            pos += 1
            continue
        while pos < n and data[pos] == 0xFF:
            pos += 1
        if pos >= n:
            break
        marker = data[pos]
        pos += 1

        if marker == 0xD9:  # EOI
            return pos
        if marker == 0x00 or (0xD0 <= marker <= 0xD7) or marker == 0x01:
            continue
        if marker == 0xDA:  # SOS: scan entropy-coded data until next non-RST marker
            if pos + 2 > n:
                break
            (seg_len,) = struct.unpack(">H", data[pos : pos + 2])
            pos += seg_len
            while pos + 1 < n:
                if data[pos] == 0xFF:
                    nxt = data[pos + 1]
                    if nxt == 0x00 or (0xD0 <= nxt <= 0xD7):
                        pos += 2
                        continue
                    if nxt == 0xFF:
                        pos += 1
                        continue
                    if nxt == 0xD9:
                        return pos + 2
                    break
                pos += 1
            continue

        if pos + 2 > n:
            break
        (seg_len,) = struct.unpack(">H", data[pos : pos + 2])
        pos += seg_len

    fallback = data.rfind(JPEG_EOI)
    return fallback + 2 if fallback != -1 else None


def find_eof_offset(data: bytes) -> tuple[str | None, int | None]:
    """Return (format_label, eof_offset) for PNG or JPEG bytes."""
    if data.startswith(PNG_SIGNATURE):
        return "PNG (IEND)", _find_png_eof(data)
    if data.startswith(JPEG_SOI):
        return "JPEG (FF D9)", _find_jpeg_eof(data)
    return None, None


def collect_eof_data(data: bytes) -> dict[str, Any]:
    """Analyze bytes appended after PNG IEND or JPEG FF D9 markers."""
    fmt, eof_offset = find_eof_offset(data)
    if fmt is None:
        return {
            "supported": False,
            "marker": None,
            "eof_offset": None,
            "total_bytes": len(data),
            "has_trailing_data": False,
            "trailing_bytes": 0,
            "hex_preview": "",
            "ascii_preview": "",
            "eof_stego_detected": False,
            "detected_filename": None,
            "carved_filename": None,
            "carved_size_bytes": 0,
            "carved_base64": None,
        }

    if eof_offset is None:
        return {
            "supported": True,
            "marker": fmt,
            "eof_offset": None,
            "total_bytes": len(data),
            "has_trailing_data": False,
            "trailing_bytes": 0,
            "hex_preview": "",
            "ascii_preview": "",
            "eof_stego_detected": False,
            "detected_filename": None,
            "carved_filename": None,
            "carved_size_bytes": 0,
            "carved_base64": None,
            "error": f"Could not locate valid {fmt} end-of-file marker.",
        }

    trailing = data[eof_offset:]
    preview = trailing[:256]
    ascii_preview = "".join(chr(b) if 32 <= b <= 126 else "." for b in preview)

    eof_stego_detected = False
    detected_filename: str | None = None
    carved_bytes = trailing
    carved_filename: str | None = "carved_payload.bin" if trailing else None

    if trailing.startswith(EOF_STEGO_MAGIC) and len(trailing) >= len(EOF_STEGO_MAGIC) + 2:
        fname_offset = len(EOF_STEGO_MAGIC)
        (fname_len,) = struct.unpack(">H", trailing[fname_offset : fname_offset + 2])
        payload_offset = fname_offset + 2 + fname_len
        if fname_len > 0 and payload_offset <= len(trailing):
            try:
                raw_name = trailing[fname_offset + 2 : payload_offset].decode("utf-8")
                safe_name = Path(raw_name).name.strip() or "hidden_file.bin"
                eof_stego_detected = True
                detected_filename = safe_name
                carved_filename = safe_name
                carved_bytes = trailing[payload_offset:]
            except UnicodeDecodeError:
                pass

    carved_base64 = (
        base64.b64encode(carved_bytes).decode("ascii") if trailing else None
    )

    return {
        "supported": True,
        "marker": fmt,
        "eof_offset": eof_offset,
        "total_bytes": len(data),
        "has_trailing_data": len(trailing) > 0,
        "trailing_bytes": len(trailing),
        "hex_preview": preview.hex(" "),
        "ascii_preview": ascii_preview,
        "eof_stego_detected": eof_stego_detected,
        "detected_filename": detected_filename,
        "carved_filename": carved_filename,
        "carved_size_bytes": len(carved_bytes) if trailing else 0,
        "carved_base64": carved_base64,
    }


def inspect_eof_data(data: bytes) -> None:
    """Check for extra bytes appended after PNG IEND or JPEG FF D9 markers."""
    print("\n=== Appended EOF Data ===")
    result = collect_eof_data(data)
    if not result["supported"]:
        print("  Unsupported signature for EOF marker check (expected PNG or JPEG).")
        return
    if result.get("error"):
        print(f"  {result['error']}")
        return
    if not result["has_trailing_data"]:
        print(
            f"  Clean: no extra bytes after {result['marker']} marker "
            f"(offset {result['eof_offset']}/{result['total_bytes']})."
        )
        return

    print(
        f"  ALERT: Found {result['trailing_bytes']} trailing byte(s) after "
        f"{result['marker']} at offset {result['eof_offset']}!"
    )
    preview_len = len(result["ascii_preview"])
    print(f"  Hex preview (first {preview_len} bytes): {result['hex_preview']}")
    print(f"  ASCII preview: {result['ascii_preview']!r}")


def collect_strings(
    data: bytes, min_length: int = 4, max_strings: int = 100
) -> dict[str, Any]:
    """Extract readable ASCII strings from raw image bytes."""
    pattern = re.compile(rb"[\x20-\x7e]{" + str(min_length).encode("ascii") + rb",}")
    matches = [m.group(0).decode("ascii") for m in pattern.finditer(data)]
    return {
        "total_count": len(matches),
        "strings": matches[:max_strings],
        "truncated": len(matches) > max_strings,
    }


def extract_strings(data: bytes, min_length: int = 4, max_strings: int = 100) -> None:
    """Extract and print readable ASCII strings found in raw image bytes."""
    print(f"\n=== Readable ASCII Strings (min length {min_length}) ===")
    result = collect_strings(data, min_length=min_length, max_strings=max_strings)
    matches = result["strings"]

    if not matches:
        print("  None found.")
        return

    print(f"  Found {result['total_count']} string(s):")
    for idx, text in enumerate(matches, start=1):
        print(f"  {idx:>3}. {text!r}")
    if result["truncated"]:
        omitted = result["total_count"] - len(matches)
        print(f"  ... ({omitted} more omitted; use --max-strings to show more)")


def generate_lsb_bitplanes(img: Image.Image) -> dict[str, dict[str, Any]]:
    """Compute Red, Green, and Blue LSB bit-plane images and 1-bit percentages."""
    rgb = np.array(img.convert("RGB"), dtype=np.uint8)
    planes: dict[str, dict[str, Any]] = {}

    for ch_idx, ch_name in enumerate(("red", "green", "blue")):
        lsb_plane = (rgb[:, :, ch_idx] & np.uint8(1)) * np.uint8(255)
        ones_pct = round(float(np.mean(lsb_plane > 0) * 100.0), 2)
        planes[ch_name] = {
            "image": Image.fromarray(lsb_plane, mode="L"),
            "ones_percentage": ones_pct,
        }

    return planes


def _pov_chi_square_stats(values: np.ndarray) -> tuple[float, float, int]:
    """Run Westfeld & Pfitzmann's Pairs of Values (PoV) Chi-Square test on 1D uint8 pixels."""
    counts = np.bincount(values, minlength=256)
    even = counts[0::2].astype(np.float64)
    odd = counts[1::2].astype(np.float64)
    pair_totals = even + odd

    mask = pair_totals >= 4
    if not np.any(mask):
        mask = pair_totals >= 2
    if not np.any(mask):
        return 0.0, 0.0, 0

    expected = pair_totals[mask] / 2.0
    stat = float(2.0 * np.sum(((even[mask] - expected) ** 2) / expected))
    df = int(np.sum(mask))
    p_value = float(chi2.sf(stat, df))
    return p_value, stat, df


def compute_pov_chi_square(img: Image.Image) -> dict[str, Any]:
    """Compute Westfeld & Pfitzmann PoV Chi-Square steganalysis across R, G, and B channels."""
    rgb = np.array(img.convert("RGB"), dtype=np.uint8)
    total_pixels = rgb.shape[0] * rgb.shape[1]

    # Sample sequential prefixes (1%, 2%, 3%, 5%, 10%, ..., 100%) to catch partial sequential LSB embedding
    fractions = [0.01, 0.02, 0.03, 0.05] + [step / 20.0 for step in range(2, 21)]
    prefix_lengths = sorted(
        {
            max(64, int(total_pixels * frac))
            for frac in fractions
            if max(64, int(total_pixels * frac)) <= total_pixels
        }
    )
    if total_pixels not in prefix_lengths:
        prefix_lengths.append(total_pixels)

    channels: dict[str, dict[str, Any]] = {}
    channel_scores: list[float] = []

    for ch_idx, ch_name in enumerate(("red", "green", "blue")):
        flat = rgb[:, :, ch_idx].ravel()
        full_p, full_stat, full_df = _pov_chi_square_stats(flat)

        prefix_peak_p = full_p
        for length in prefix_lengths:
            p_val, _, df = _pov_chi_square_stats(flat[:length])
            # Require either multiple populated pairs or a substantial prefix so 1-bin noise doesn't dominate
            if df >= 5 or length >= max(256, int(total_pixels * 0.05)):
                if p_val > prefix_peak_p:
                    prefix_peak_p = p_val

        score = max(full_p, 0.85 * prefix_peak_p)
        channel_scores.append(score)

        channels[ch_name] = {
            "p_value": round(full_p, 6),
            "prefix_peak_p_value": round(prefix_peak_p, 6),
            "chi2_stat": round(full_stat, 4),
            "degrees_of_freedom": full_df,
        }

    overall_prob = (
        0.65 * max(channel_scores) + 0.35 * (sum(channel_scores) / len(channel_scores))
    ) * 100.0
    stego_probability = round(min(100.0, max(0.0, overall_prob)), 2)

    if stego_probability >= 60.0:
        verdict = "Likely Stego"
    elif stego_probability >= 25.0:
        verdict = "Suspicious"
    else:
        verdict = "Clean"

    return {
        "channels": channels,
        "stego_probability": stego_probability,
        "verdict": verdict,
    }


def save_lsb_bitplanes(img: Image.Image, image_path: Path, out_dir: Path) -> None:
    """Save the LSB (bit 0) plane of Red, Green, and Blue channels as PNGs."""
    print(f"\n=== LSB Bit-Plane Images ({out_dir}/) ===")
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = image_path.stem
    planes = generate_lsb_bitplanes(img)

    for ch_name, plane_data in planes.items():
        out_path = out_dir / f"{stem}_{ch_name}_lsb.png"
        plane_data["image"].save(out_path, format="PNG")
        print(
            f"  Saved {out_path} "
            f"({ch_name.capitalize()} LSB 1-bits: {plane_data['ones_percentage']:.2f}%)"
        )


def analyze_bytes(
    raw_bytes: bytes, min_str_len: int = 4, max_strings: int = 100
) -> dict[str, Any]:
    """Run all detect checks on raw PNG/JPEG bytes and return structured results."""
    with Image.open(io.BytesIO(raw_bytes)) as img:
        if img.format not in ("PNG", "JPEG"):
            raise ValueError(
                f"Unsupported image format {img.format!r}. Only PNG and JPEG are supported."
            )

        metadata = collect_metadata(img)
        eof_data = collect_eof_data(raw_bytes)
        strings_data = collect_strings(
            raw_bytes, min_length=min_str_len, max_strings=max_strings
        )

        planes = generate_lsb_bitplanes(img)
        bitplanes: dict[str, dict[str, Any]] = {}
        for ch_name, plane_data in planes.items():
            buf = io.BytesIO()
            plane_data["image"].save(buf, format="PNG")
            encoded_b64 = base64.b64encode(buf.getvalue()).decode("ascii")
            bitplanes[ch_name] = {
                "ones_percentage": plane_data["ones_percentage"],
                "data_url": f"data:image/png;base64,{encoded_b64}",
            }

        chi_square = compute_pov_chi_square(img)

        return {
            "format": img.format,
            "mode": img.mode,
            "width": img.size[0],
            "height": img.size[1],
            "size_bytes": len(raw_bytes),
            "metadata": metadata,
            "eof": eof_data,
            "strings": strings_data,
            "bitplanes": bitplanes,
            "chi_square": chi_square,
        }


def inspect_image(
    image_path: Path,
    bitplanes_dir: Path,
    min_str_len: int,
    max_strings: int,
) -> None:
    """Run all steganography inspection checks on an image file."""
    if not image_path.is_file():
        raise FileNotFoundError(f"Image not found: {image_path}")

    raw_bytes = image_path.read_bytes()
    print(f"Inspecting: {image_path} ({len(raw_bytes)} bytes)")

    with Image.open(image_path) as img:
        print(f"Format: {img.format}, Mode: {img.mode}, Size: {img.size[0]}x{img.size[1]}\n")
        inspect_metadata(img)
        inspect_eof_data(raw_bytes)
        extract_strings(raw_bytes, min_length=min_str_len, max_strings=max_strings)
        save_lsb_bitplanes(img, image_path, bitplanes_dir)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Inspect a PNG or JPEG image for hidden data (metadata, EOF, strings, LSB bit planes)."
    )
    parser.add_argument("image", type=Path, help="Path to the PNG or JPEG image to inspect.")
    parser.add_argument(
        "--bitplanes-dir",
        type=Path,
        default=Path("bitplanes"),
        help="Directory to save R/G/B LSB bit-plane images (default: bitplanes).",
    )
    parser.add_argument(
        "--min-str-len",
        type=int,
        default=4,
        help="Minimum ASCII string length to extract (default: 4).",
    )
    parser.add_argument(
        "--max-strings",
        type=int,
        default=100,
        help="Maximum number of extracted strings to print (default: 100).",
    )
    args = parser.parse_args()

    inspect_image(args.image, args.bitplanes_dir, args.min_str_len, args.max_strings)


if __name__ == "__main__":
    main()
