import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FileText,
  Loader2,
  Lock,
  Search,
  ShieldAlert,
  Tag,
} from "lucide-react";
import { analyzeImage } from "../api";
import type { AnalyzeResponse } from "../types";
import { DropZone, formatBytes } from "./DropZone";

export function AnalyzerTab() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stringFilter, setStringFilter] = useState("");
  const [copiedText, setCopiedText] = useState(false);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleAnalyze = async (selected: File) => {
    setFile(selected);
    setError(null);
    setResult(null);
    setStringFilter("");
    setLoading(true);
    try {
      const data = await analyzeImage(selected);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to analyze image.");
    } finally {
      setLoading(false);
    }
  };

  const filteredStrings = useMemo(() => {
    if (!result) return [];
    const q = stringFilter.trim().toLowerCase();
    if (!q) return result.strings.strings;
    return result.strings.strings.filter((s) => s.toLowerCase().includes(q));
  }, [result, stringFilter]);

  const copyDecoded = async () => {
    if (!result?.lsb_extraction.message) return;
    await navigator.clipboard.writeText(result.lsb_extraction.message);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 1800);
  };

  const downloadCarvedFile = () => {
    const b64 = result?.eof.carved_base64;
    if (!b64) return;
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = result.eof.carved_filename || "carved_payload.bin";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <DropZone
        accept="image/png,image/jpeg,.png,.jpg,.jpeg"
        label="Drop a PNG or JPEG image to inspect, or click to browse"
        hint="Checks EXIF & metadata, EOF trailing bytes, readable ASCII strings, R/G/B LSB bit planes, and auto-decodes hidden LSB text"
        file={file}
        onFileSelect={handleAnalyze}
        disabled={loading}
      />

      {loading && (
        <div className="flex items-center justify-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-8 text-sm text-cyan-300">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Running forensic steganography checks...</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
          <div>
            <p className="font-medium">Analysis failed</p>
            <p className="mt-0.5 text-rose-300/90">{error}</p>
          </div>
        </div>
      )}

      {result && (
        <div className="space-y-6">
          {/* Steganalysis Verdict & Chi-Square Score */}
          <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-cyan-400" />
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
                    Steganalysis Verdict &amp; Chi-Square Score
                  </h2>
                </div>
                <p className="text-xs text-slate-400">
                  Westfeld &amp; Pfitzmann Pairs of Values (PoV) Chi-Square test across RGB channels
                </p>
              </div>

              <div className="flex items-center gap-3">
                <span className="font-mono text-2xl font-bold text-slate-100">
                  {result.chi_square.stego_probability.toFixed(1)}%
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${
                    result.chi_square.verdict === "Likely Stego"
                      ? "bg-rose-500/15 text-rose-300 ring-rose-500/40"
                      : result.chi_square.verdict === "Suspicious"
                        ? "bg-amber-500/15 text-amber-300 ring-amber-500/40"
                        : "bg-emerald-500/15 text-emerald-300 ring-emerald-500/40"
                  }`}
                >
                  {result.chi_square.verdict === "Clean" ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  )}
                  {result.chi_square.verdict}
                </span>
              </div>
            </div>

            {/* Stego probability bar */}
            <div className="mt-4">
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    result.chi_square.verdict === "Likely Stego"
                      ? "bg-rose-500"
                      : result.chi_square.verdict === "Suspicious"
                        ? "bg-amber-400"
                        : "bg-emerald-400"
                  }`}
                  style={{
                    width: `${Math.min(100, Math.max(2, result.chi_square.stego_probability))}%`,
                  }}
                />
              </div>
            </div>

            {/* Per-channel p-values */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(
                [
                  { key: "red", label: "Red Channel", accent: "text-rose-400" },
                  { key: "green", label: "Green Channel", accent: "text-emerald-400" },
                  { key: "blue", label: "Blue Channel", accent: "text-sky-400" },
                ] as const
              ).map(({ key, label, accent }) => {
                const ch = result.chi_square.channels[key];
                return (
                  <div
                    key={key}
                    className="rounded-lg border border-slate-800 bg-slate-950/75 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className={`font-semibold ${accent}`}>{label}</span>
                      <span className="font-mono text-slate-400">
                        df={ch.degrees_of_freedom}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-baseline justify-between font-mono">
                      <span className="text-slate-400">Full p-value:</span>
                      <span className="text-slate-100">{ch.p_value.toFixed(6)}</span>
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between font-mono">
                      <span className="text-slate-400">Seq. prefix peak p:</span>
                      <span className="text-cyan-300">
                        {ch.prefix_peak_p_value.toFixed(6)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-xs text-slate-300">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                <strong className="text-slate-100">Format:</strong> {result.format} ({result.mode})
              </span>
              <span>
                <strong className="text-slate-100">Dimensions:</strong> {result.width} x{" "}
                {result.height}
              </span>
              <span>
                <strong className="text-slate-100">File size:</strong>{" "}
                {formatBytes(result.size_bytes)}
              </span>
            </div>
            <span className="text-slate-400">
              Bit-planes rendered crisp (pixelated) to highlight LSB patterns
            </span>
          </div>

          <section>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-300">
              Visual Bit-Plane Comparison
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/80">
                <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2 text-xs">
                  <span className="font-semibold text-slate-200">Original Image</span>
                  <span className="text-slate-400">{result.format}</span>
                </div>
                <div className="flex aspect-square items-center justify-center bg-slate-950 p-2">
                  {previewUrl && (
                    <img
                      src={previewUrl}
                      alt="Original upload"
                      className="pixelated max-h-full max-w-full rounded object-contain"
                    />
                  )}
                </div>
              </div>

              {(
                [
                  { key: "red", label: "Red LSB (Bit 0)", accent: "text-rose-400" },
                  { key: "green", label: "Green LSB (Bit 0)", accent: "text-emerald-400" },
                  { key: "blue", label: "Blue LSB (Bit 0)", accent: "text-sky-400" },
                ] as const
              ).map(({ key, label, accent }) => {
                const plane = result.bitplanes[key];
                return (
                  <div
                    key={key}
                    className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/80"
                  >
                    <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2 text-xs">
                      <span className={`font-semibold ${accent}`}>{label}</span>
                      <span className="font-mono text-slate-400">
                        {plane.ones_percentage.toFixed(2)}% 1-bits
                      </span>
                    </div>
                    <div className="flex aspect-square items-center justify-center bg-slate-950 p-2">
                      <img
                        src={plane.data_url}
                        alt={label}
                        className="pixelated max-h-full max-w-full rounded object-contain"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Auto-Decoded LSB Text */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileCode2 className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    Auto-Decoded LSB Text
                  </h3>
                </div>
                {result.lsb_extraction.found && !result.lsb_extraction.encrypted && (
                  <button
                    type="button"
                    onClick={copyDecoded}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-cyan-500/60 hover:text-cyan-200"
                  >
                    {copiedText ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                )}
              </div>

              {result.lsb_extraction.found && result.lsb_extraction.encrypted ? (
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300 ring-1 ring-amber-500/30">
                    <Lock className="h-3.5 w-3.5" />
                    Encrypted AES-256-GCM payload (ENC1:) detected
                  </div>
                  <p className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300">
                    Switch to the <strong>Extract Secret</strong> tab and enter the password to decrypt this message.
                  </p>
                </div>
              ) : result.lsb_extraction.found ? (
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/30">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Hidden STEG payload detected
                  </div>
                  <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-emerald-200">
                    {result.lsb_extraction.message}
                  </pre>
                </div>
              ) : (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-400">
                  No STEG-encoded LSB payload detected.
                  {result.lsb_extraction.error && (
                    <span className="mt-1 block text-slate-500">
                      Detail: {result.lsb_extraction.error}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Appended EOF Bytes */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {result.eof.has_trailing_data ? (
                    <AlertTriangle className="h-4 w-4 text-amber-400" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  )}
                  <h3 className="text-sm font-semibold text-slate-100">
                    Appended EOF Bytes
                  </h3>
                </div>
                {result.eof.marker && (
                  <span className="font-mono text-xs text-slate-400">
                    {result.eof.marker}
                  </span>
                )}
              </div>

              {result.eof.has_trailing_data ? (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 font-medium text-amber-300 ring-1 ring-amber-500/30">
                      {result.eof.trailing_bytes} extra byte(s) after offset{" "}
                      {result.eof.eof_offset}
                    </div>

                    {result.eof.carved_base64 && (
                      <button
                        type="button"
                        onClick={downloadCarvedFile}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Carved File
                      </button>
                    )}
                  </div>

                  {result.eof.detected_filename && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-cyan-200">
                      <span>
                        <strong>EOFSTEGO1 File Detected:</strong>{" "}
                        <span className="font-mono">{result.eof.detected_filename}</span>
                      </span>
                      <span className="font-mono text-cyan-300">
                        {formatBytes(result.eof.carved_size_bytes ?? 0)}
                      </span>
                    </div>
                  )}

                  <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono">
                    <p className="text-[11px] uppercase tracking-wider text-slate-400">
                      ASCII Preview
                    </p>
                    <p className="break-all text-amber-200">{result.eof.ascii_preview}</p>
                    <p className="pt-1 text-[11px] uppercase tracking-wider text-slate-400">
                      Hex Preview
                    </p>
                    <p className="break-all text-slate-300">{result.eof.hex_preview}</p>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300">
                  {result.eof.error ? (
                    <span className="text-amber-300">{result.eof.error}</span>
                  ) : (
                    <span>
                      Clean — no extra bytes found after {result.eof.marker} (offset{" "}
                      {result.eof.eof_offset}/{result.eof.total_bytes}).
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Metadata / EXIF */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Tag className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    Metadata / EXIF
                  </h3>
                </div>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                  {result.metadata.length} tag(s)
                </span>
              </div>

              {result.metadata.length === 0 ? (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-400">
                  No EXIF tags, PNG text chunks, or comments found.
                </div>
              ) : (
                <div className="max-h-56 overflow-auto rounded-lg border border-slate-800 bg-slate-950">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-900 text-slate-400">
                      <tr>
                        <th className="px-3 py-2 font-medium">Source</th>
                        <th className="px-3 py-2 font-medium">Key</th>
                        <th className="px-3 py-2 font-medium">Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {result.metadata.map((item, idx) => (
                        <tr key={`${item.source}-${item.key}-${idx}`}>
                          <td className="whitespace-nowrap px-3 py-2 font-mono text-cyan-300">
                            {item.source}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 font-medium text-slate-200">
                            {item.key}
                          </td>
                          <td className="break-all px-3 py-2 font-mono text-slate-300">
                            {typeof item.value === "string"
                              ? item.value
                              : JSON.stringify(item.value)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Extracted ASCII Strings */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    Extracted ASCII Strings
                  </h3>
                </div>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                  {result.strings.total_count} found
                  {result.strings.truncated
                    ? ` (showing ${result.strings.strings.length})`
                    : ""}
                </span>
              </div>

              <div className="relative mb-2.5">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                <input
                  type="text"
                  value={stringFilter}
                  onChange={(e) => setStringFilter(e.target.value)}
                  placeholder="Filter extracted strings..."
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              {filteredStrings.length === 0 ? (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-400">
                  No matching ASCII strings.
                </div>
              ) : (
                <div className="max-h-48 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-2 font-mono text-xs">
                  {filteredStrings.map((str, idx) => (
                    <div
                      key={`${idx}-${str}`}
                      className="flex gap-2 rounded px-2 py-1 hover:bg-slate-900"
                    >
                      <span className="w-7 shrink-0 select-none text-right text-slate-500">
                        {idx + 1}.
                      </span>
                      <span className="break-all text-slate-200">{str}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
