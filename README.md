# StegoLab — LSB Steganography & Image Forensics Suite

StegoLab is a full-stack steganography and digital image forensics project combining standalone Python CLI tools, a FastAPI backend, and a React + TypeScript + Vite + Tailwind CSS web studio.

---

## Project Architecture

```text
stego-project/
├── hide.py                  # CLI & reusable LSB encoder (STEG header + UTF-8/raw payload)
├── reveal.py                # CLI & reusable LSB decoder
├── detect.py                # CLI & reusable forensic analyzer (metadata, EOF, strings, bit planes, PoV Chi-Square)
├── requirements.txt         # Core CLI dependencies (pillow, numpy)
├── test.png                 # Sample 100x100 RGB carrier PNG
├── secret.png               # Sample stego PNG generated from test.png
├── start.ps1                # One-command PowerShell launcher for backend + frontend
├── backend/
│   ├── main.py              # FastAPI app (CORS, AES-256-GCM encryption, API endpoints)
│   └── requirements.txt     # Backend dependencies (fastapi, uvicorn, cryptography, scipy, ...)
└── frontend/
    ├── package.json         # React 18, TypeScript, Vite 6, Tailwind CSS v4, lucide-react
    ├── vite.config.ts
    └── src/
        ├── App.tsx          # 3-tab StegoLab shell (Forensic Analyzer, Hide Secret, Extract Secret)
        ├── api.ts           # Typed Fetch client targeting http://localhost:8000
        ├── types.ts         # TypeScript interfaces matching FastAPI payloads
        └── components/
            ├── DropZone.tsx     # Shared drag-and-drop / file picker component
            ├── AnalyzerTab.tsx  # Steganalysis verdict, R/G/B LSB bit-plane grid, EOF carving & metadata cards
            ├── EncodeTab.tsx    # LSB Text (PNG + optional AES-256) & EOF File Attachment (PNG/JPEG)
            └── DecodeTab.tsx    # LSB message extraction & optional AES-256 decryption
```

---

## Forensic & Steganographic Techniques

### 1. LSB Bit-Plane Slicing & `STEG` Embedding
- **Embedding (`hide.py`)**: Converts the image to `RGB` (or `RGBA` if an alpha channel is present), packs a 4-byte magic prefix (`STEG`) + 4-byte big-endian payload length (`>I`) + payload bytes into bits via `numpy.unpackbits`, and writes them into bit 0 of the flattened pixel channels: `(channel & 0xFE) | bit`.
- **Visual Bit-Plane Slicing (`detect.py`)**: Extracts bit 0 of the Red, Green, and Blue channels independently (`(channel & 1) * 255`) as 8-bit grayscale (`L`) PNGs and calculates each channel's percentage of `1`-bits. Rendering bit planes with crisp/pixelated scaling makes sequential LSB modifications immediately visible against natural or uniform backgrounds.

### 2. Westfeld & Pfitzmann Pairs of Values ($\chi^2$) Steganalysis
- Implemented in `compute_pov_chi_square` (`detect.py`) using `scipy.stats.chi2.sf`.
- Groups 8-bit pixel intensities into 128 **Pairs of Values (PoVs)** $(2i, 2i+1)$ for $i \in [0, 127]$. Under random/encrypted LSB replacement, $n_{2i}$ and $n_{2i+1}$ equalize toward $E_i = (n_{2i} + n_{2i+1}) / 2$.
- Computes the full-channel PoV $\chi^2$ $p$-value and scans sequential pixel prefixes (`1%`, `2%`, `3%`, `5%`, `10%`, ..., `100%`) per channel so shorter sequential messages embedded at the start of an image are still detected via `prefix_peak_p_value`.
- Combines per-channel scores into an overall `stego_probability` (`0`–`100%`) and assigns a verdict:
  - **Clean**: `< 25%`
  - **Suspicious**: `25%`–`59.99%`
  - **Likely Stego**: `>= 60%`

### 3. EXIF & Metadata Parsing
- `collect_metadata` (`detect.py`) inspects:
  - Pillow `img.info` entries (including JPEG `comment` bytes and binary blobs reported by byte length)
  - PNG text chunks (`tEXt`, `zTXt`, `iTXt` exposed via `img.text`)
  - EXIF tags and nested IFDs (`ExifTags.IFD.Exif` and `ExifTags.IFD.GPSInfo`) via `img.getexif()`.
- Raw file bytes are also scanned with regex (`[\x20-\x7e]{4,}`) to extract printable ASCII strings.

### 4. EOF Injection & File Carving
- **Marker Parsing (`find_eof_offset` in `detect.py`)**:
  - **PNG**: Walks chunk headers from byte 8 (`length` + `type` + `data` + `CRC`) up to the `IEND` chunk end rather than relying on naive substring search.
  - **JPEG**: Parses segment markers and entropy-coded scan (`FF DA`) byte-stuffing (`FF 00`, `RSTn`) up to the `FF D9` (EOI) marker, with `rfind(b"\xff\xd9")` fallback.
- **Injection (`POST /api/encode-file`)**: Appends `EOFSTEGO1:` + 2-byte big-endian filename length (`>H`) + UTF-8 filename + raw file bytes immediately after `IEND` or `FF D9`.
- **Carving (`POST /api/analyze`)**: Inspects any trailing bytes after the EOF marker, parses `EOFSTEGO1:` metadata if present (reporting `detected_filename`), and returns the carved trailing payload as Base64 (`carved_base64`) for direct download—even for raw/non-`EOFSTEGO1:` appended files (`carved_payload.bin`).

### 5. Optional AES-256-GCM Password Encryption
- When a `password` is supplied to `POST /api/encode`:
  - Generates a 16-byte random salt and 12-byte random nonce (`os.urandom`).
  - Derives a 32-byte AES-256 key using `PBKDF2HMAC` (SHA-256, `200,000` iterations).
  - Encrypts the UTF-8 message with `AESGCM` and prepends `ENC1:` + `salt` (16B) + `nonce` (12B) + `ciphertext` before embedding into the PNG LSBs.
- During `POST /api/decode`, payloads starting with `ENC1:` require the matching `password` to decrypt, returning HTTP `400` (`"Incorrect password or corrupted payload"`) on authentication/decryption failure.

---

## Setup Instructions

### Prerequisites
- Python 3.11+ (tested with Python 3.13.1)
- Node.js 20+ and npm (tested with Node v22.13.1 / npm 10.9.2)

### 1. Install Python Dependencies
```powershell
python -m pip install -r backend/requirements.txt
```

### 2. Install Frontend Dependencies
```powershell
cd frontend
npm install
cd ..
```

### 3. Run Both Servers (One Command)
From the project root on Windows PowerShell:
```powershell
.\start.ps1
```
This launches:
- **FastAPI backend**: `http://127.0.0.1:8000` (interactive API docs at `http://127.0.0.1:8000/docs`)
- **Vite frontend**: `http://127.0.0.1:5173/`

Press `Ctrl+C` in the terminal to stop both servers cleanly.

### CLI Usage (Standalone Scripts)
```powershell
# Hide a message in test.png -> secret.png
python hide.py test.png "Hello, this is a top-secret LSB message!"

# Reveal hidden message from secret.png
python reveal.py secret.png

# Inspect metadata, EOF trailing bytes, ASCII strings, and save R/G/B LSB planes into bitplanes/
python detect.py secret.png
```

---

## API Endpoints

CORS is enabled for all origins (`allow_origins=["*"]`, exposing `Content-Disposition`).

### `POST /api/analyze`
Inspects an uploaded PNG or JPEG image (`multipart/form-data` field: `file`).
- **Response (`application/json`)**:
  - `filename`, `format`, `mode`, `width`, `height`, `size_bytes`
  - `metadata`: list of `{ source, key, value }` entries
  - `eof`: `{ supported, marker, eof_offset, total_bytes, has_trailing_data, trailing_bytes, hex_preview, ascii_preview, eof_stego_detected, detected_filename, carved_filename, carved_size_bytes, carved_base64 }`
  - `strings`: `{ total_count, strings, truncated }`
  - `bitplanes`: `{ red, green, blue }` each with `{ ones_percentage, data_url }` (`data:image/png;base64,...`)
  - `chi_square`: `{ channels: { red, green, blue }, stego_probability, verdict }`
  - `lsb_extraction`: `{ found, encrypted, message, error }`

### `POST /api/encode`
Embeds a text message into an uploaded PNG image (`multipart/form-data` fields: `file`, `message`, optional `password`).
- **Response**: Downloadable `secret.png` (`image/png`, `Content-Disposition: attachment; filename="secret.png"`).

### `POST /api/decode`
Extracts a hidden LSB message from an uploaded PNG image (`multipart/form-data` fields: `file`, optional `password`).
- **Response (`application/json`)**: `{ "message": "..." }` (or HTTP `400` if no payload is found, password is missing, or decryption fails).

### `POST /api/encode-file`
Appends a secret file after a PNG or JPEG cover image's EOF marker (`multipart/form-data` fields: `file`, `secret_file`).
- **Response**: Downloadable cover image (`image/png` or `image/jpeg`, `Content-Disposition: attachment; filename="<name>_eof.<ext>"`) containing `EOFSTEGO1:` + filename + secret bytes.
