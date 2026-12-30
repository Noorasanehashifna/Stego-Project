import { useEffect, useRef, useState } from "react";
import {
  Download,
  Eye,
  EyeOff,
  FileArchive,
  KeyRound,
  Loader2,
  Lock,
  Paperclip,
  ShieldAlert,
} from "lucide-react";
import { encodeFileEof, encodeImage } from "../api";
import { DropZone, formatBytes } from "./DropZone";

type EncodeMode = "lsb" | "eof";

export function EncodeTab() {
  const [mode, setMode] = useState<EncodeMode>("lsb");

  const [file, setFile] = useState<File | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);

  // LSB text mode state
  const [message, setMessage] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // EOF file mode state
  const [secretFile, setSecretFile] = useState<File | null>(null);
  const secretInputRef = useRef<HTMLInputElement | null>(null);

  const [outputBlob, setOutputBlob] = useState<Blob | null>(null);
  const [outputFilename, setOutputFilename] = useState("secret.png");
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setSourcePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setSourcePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!outputBlob) {
      setOutputUrl(null);
      return;
    }
    const url = URL.createObjectURL(outputBlob);
    setOutputUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [outputBlob]);

  const switchMode = (nextMode: EncodeMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setFile(null);
    setSecretFile(null);
    setOutputBlob(null);
    setError(null);
    setOutputFilename("secret.png");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError(
        mode === "lsb"
          ? "Please upload a PNG image first."
          : "Please upload a PNG or JPEG cover image first."
      );
      return;
    }

    if (mode === "lsb") {
      if (!message.trim()) {
        setError("Please enter a secret message to embed.");
        return;
      }

      setError(null);
      setOutputBlob(null);
      setLoading(true);
      try {
        const blob = await encodeImage(file, message, password || undefined);
        setOutputBlob(blob);
        setOutputFilename("secret.png");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to encode message.");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!secretFile) {
      setError("Please attach a secret file to hide after the image EOF marker.");
      return;
    }

    setError(null);
    setOutputBlob(null);
    setLoading(true);
    try {
      const { blob, filename } = await encodeFileEof(file, secretFile);
      setOutputBlob(blob);
      setOutputFilename(filename);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to inject file after EOF."
      );
    } finally {
      setLoading(false);
    }
  };

  const isSubmitDisabled =
    loading ||
    !file ||
    (mode === "lsb" ? !message.trim() : !secretFile);

  return (
    <div className="space-y-5">
      {/* Mode toggle */}
      <div className="inline-flex w-full flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 p-1.5 sm:w-auto">
        <button
          type="button"
          onClick={() => switchMode("lsb")}
          className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition sm:flex-initial ${
            mode === "lsb"
              ? "bg-slate-800 text-cyan-300 ring-1 ring-cyan-500/40"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Lock className="h-3.5 w-3.5" />
          LSB Text Message (PNG)
        </button>
        <button
          type="button"
          onClick={() => switchMode("eof")}
          className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition sm:flex-initial ${
            mode === "eof"
              ? "bg-slate-800 text-cyan-300 ring-1 ring-cyan-500/40"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Paperclip className="h-3.5 w-3.5" />
          EOF File Attachment (PNG/JPEG)
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              {mode === "lsb"
                ? "1. Upload Carrier PNG"
                : "1. Upload Cover Image (PNG or JPEG)"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {mode === "lsb"
                ? "Lossless PNG images preserve every LSB bit accurately."
                : "Appends EOFSTEGO1: + filename + file bytes right after IEND or FF D9."}
            </p>
          </div>

          <DropZone
            accept={
              mode === "lsb"
                ? "image/png,.png"
                : "image/png,image/jpeg,.png,.jpg,.jpeg"
            }
            label={
              mode === "lsb"
                ? "Drop a PNG image here, or click to select"
                : "Drop a PNG or JPEG cover image here, or click to select"
            }
            hint={
              mode === "lsb"
                ? "Only lossless PNG files are supported for LSB embedding"
                : "Supports both PNG and JPEG cover images"
            }
            file={file}
            onFileSelect={(selected) => {
              setFile(selected);
              setOutputBlob(null);
              setError(null);
            }}
            disabled={loading}
          />

          {mode === "lsb" ? (
            <>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="secret-message"
                    className="text-sm font-medium text-slate-200"
                  >
                    2. Secret Message
                  </label>
                  <span className="font-mono text-xs text-slate-400">
                    {new TextEncoder().encode(message).length} UTF-8 byte(s)
                  </span>
                </div>
                <textarea
                  id="secret-message"
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Type the hidden text you want to embed inside the image..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="encode-password"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-200"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-cyan-400" />
                    3. Password (Optional — AES-256 Encryption)
                  </label>
                </div>
                <div className="relative">
                  <input
                    id="encode-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Leave blank for unencrypted LSB embedding"
                    autoComplete="new-password"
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
            </>
          ) : (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-200">
                2. Attach Secret File
              </label>
              <input
                ref={secretInputRef}
                type="file"
                disabled={loading}
                onChange={(e) => {
                  const chosen = e.target.files?.[0] ?? null;
                  setSecretFile(chosen);
                  setOutputBlob(null);
                  setError(null);
                  e.target.value = "";
                }}
                className="hidden"
              />
              <button
                type="button"
                disabled={loading}
                onClick={() => secretInputRef.current?.click()}
                className="flex w-full items-center justify-between rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-left text-sm transition hover:border-cyan-500/70"
              >
                <span className="flex items-center gap-2.5 truncate">
                  <FileArchive className="h-4 w-4 shrink-0 text-cyan-400" />
                  {secretFile ? (
                    <span className="truncate font-medium text-slate-100">
                      {secretFile.name}
                    </span>
                  ) : (
                    <span className="text-slate-400">
                      Choose any file to hide (.txt, .pdf, .zip, etc.)
                    </span>
                  )}
                </span>
                <span className="ml-3 shrink-0 rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200">
                  {secretFile ? formatBytes(secretFile.size) : "Browse"}
                </span>
              </button>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitDisabled}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {mode === "lsb" ? "Embedding Message..." : "Injecting File..."}
              </>
            ) : mode === "lsb" ? (
              <>
                <Lock className="h-4 w-4" />
                Embed Message
              </>
            ) : (
              <>
                <Paperclip className="h-4 w-4" />
                Inject File into EOF
              </>
            )}
          </button>
        </form>

        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Output Preview
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  {outputBlob
                    ? `Ready to download ${outputFilename} (${formatBytes(outputBlob.size)})`
                    : mode === "lsb"
                      ? "Embed a message to preview and download secret.png"
                      : "Inject a secret file after EOF to preview and download"}
                </p>
              </div>
            </div>

            <div className="flex min-h-[280px] items-center justify-center rounded-xl border border-slate-800 bg-slate-950 p-4">
              {outputUrl ? (
                <img
                  src={outputUrl}
                  alt="Stego output preview"
                  className="pixelated max-h-72 max-w-full rounded object-contain"
                />
              ) : sourcePreviewUrl ? (
                <div className="text-center">
                  <img
                    src={sourcePreviewUrl}
                    alt="Original cover preview"
                    className="pixelated mx-auto max-h-56 max-w-full rounded object-contain opacity-65"
                  />
                  <p className="mt-3 text-xs text-slate-500">
                    Original cover image preview
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  No image selected yet.
                </p>
              )}
            </div>
          </div>

          <a
            href={outputUrl ?? undefined}
            download={outputFilename}
            aria-disabled={!outputUrl}
            onClick={(e) => {
              if (!outputUrl) e.preventDefault();
            }}
            className={`mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              outputUrl
                ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                : "cursor-not-allowed bg-slate-800 text-slate-500"
            }`}
          >
            <Download className="h-4 w-4" />
            {mode === "lsb" ? "Download PNG" : `Download ${outputFilename}`}
          </a>
        </div>
      </div>
    </div>
  );
}
