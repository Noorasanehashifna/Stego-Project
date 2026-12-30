import { useRef, useState } from "react";
import { ImagePlus, Upload } from "lucide-react";

interface DropZoneProps {
  accept: string;
  label: string;
  hint: string;
  file: File | null;
  onFileSelect: (file: File) => void;
  disabled?: boolean;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DropZone({
  accept,
  label,
  hint,
  file,
  onFileSelect,
  disabled = false,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || disabled) return;
    onFileSelect(files[0]);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !disabled) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-all ${
        isDragging
          ? "border-cyan-400 bg-cyan-500/10"
          : "border-slate-700 bg-slate-900/60 hover:border-cyan-500/70 hover:bg-slate-900"
      } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
        className="hidden"
      />

      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-800 text-cyan-400 ring-1 ring-slate-700 transition-transform group-hover:scale-105">
        {file ? <ImagePlus className="h-6 w-6" /> : <Upload className="h-6 w-6" />}
      </div>

      <p className="text-sm font-medium text-slate-100">{label}</p>
      <p className="mt-1 text-xs text-slate-400">{hint}</p>

      {file && (
        <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-slate-800/90 px-3 py-1 text-xs text-cyan-300 ring-1 ring-slate-700">
          <span className="max-w-[240px] truncate font-medium">{file.name}</span>
          <span className="text-slate-400">({formatBytes(file.size)})</span>
        </div>
      )}
    </div>
  );
}
