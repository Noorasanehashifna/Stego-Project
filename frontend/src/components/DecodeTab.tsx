import { useEffect, useState } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound, Loader2, ShieldAlert, Unlock } from "lucide-react";
import { decodeImage } from "../api";
import { DropZone } from "./DropZone";

export function DecodeTab() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleReveal = async () => {
    if (!file) return;
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const data = await decodeImage(file, password || undefined);
      setMessage(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to extract message.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (message === null) return;
    await navigator.clipboard.writeText(message);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Upload Stego PNG
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Select a PNG image encoded with LSB steganography to extract its hidden text.
          </p>
        </div>

        <DropZone
          accept="image/png,.png"
          label="Drop secret.png here, or click to browse"
          hint="Reads the STEG header and UTF-8 payload from image LSBs"
          file={file}
          onFileSelect={(selected) => {
            setFile(selected);
            setMessage(null);
            setError(null);
          }}
          disabled={loading}
        />

        {previewUrl && (
          <div className="flex items-center justify-center rounded-xl border border-slate-800 bg-slate-950 p-3">
            <img
              src={previewUrl}
              alt="Uploaded stego PNG"
              className="pixelated max-h-44 max-w-full rounded object-contain"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="decode-password"
            className="mb-1.5 inline-flex items-center gap-1.5 text-sm font-medium text-slate-200"
          >
            <KeyRound className="h-3.5 w-3.5 text-cyan-400" />
            Password (Optional — for ENC1: encrypted images)
          </label>
          <div className="relative">
            <input
              id="decode-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password if the payload is encrypted"
              autoComplete="current-password"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-3 pr-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-2.5 rounded p-0.5 text-slate-400 hover:text-slate-200"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div>
              <p className="font-semibold text-rose-100">Decryption / Extraction Failed</p>
              <p className="mt-0.5">{error}</p>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={handleReveal}
          disabled={!file || loading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Extracting Message...
            </>
          ) : (
            <>
              <Unlock className="h-4 w-4" />
              Reveal Message
            </>
          )}
        </button>
      </div>

      <div className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Extracted Message
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Decoded UTF-8 text recovered from LSBs
            </p>
          </div>
          {message !== null && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-500/60 hover:text-cyan-200"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Message
                </>
              )}
            </button>
          )}
        </div>

        {error && (
          <div className="mb-3 flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex-1 rounded-xl border border-slate-800 bg-slate-950 p-4">
          {message !== null ? (
            <pre className="whitespace-pre-wrap break-words font-mono text-sm text-emerald-200">
              {message}
            </pre>
          ) : (
            <p className="text-xs text-slate-500">
              Upload a stego PNG and click &ldquo;Reveal Message&rdquo; to display the hidden text here.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
