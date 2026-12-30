export interface MetadataEntry {
  source: string;
  key: string;
  value: unknown;
  byte_length?: number;
}

export interface EofAnalysis {
  supported: boolean;
  marker: string | null;
  eof_offset: number | null;
  total_bytes: number;
  has_trailing_data: boolean;
  trailing_bytes: number;
  hex_preview: string;
  ascii_preview: string;
  eof_stego_detected?: boolean;
  detected_filename?: string | null;
  carved_filename?: string | null;
  carved_size_bytes?: number;
  carved_base64?: string | null;
  error?: string;
}

export interface StringsAnalysis {
  total_count: number;
  strings: string[];
  truncated: boolean;
}

export interface BitPlaneChannel {
  ones_percentage: number;
  data_url: string;
}

export interface LsbExtractionResult {
  found: boolean;
  encrypted: boolean;
  message: string | null;
  error: string | null;
}

export interface ChiSquareChannel {
  p_value: number;
  prefix_peak_p_value: number;
  chi2_stat: number;
  degrees_of_freedom: number;
}

export interface ChiSquareAnalysis {
  channels: {
    red: ChiSquareChannel;
    green: ChiSquareChannel;
    blue: ChiSquareChannel;
  };
  stego_probability: number;
  verdict: "Clean" | "Suspicious" | "Likely Stego";
}

export interface AnalyzeResponse {
  filename: string | null;
  format: string;
  mode: string;
  width: number;
  height: number;
  size_bytes: number;
  metadata: MetadataEntry[];
  eof: EofAnalysis;
  strings: StringsAnalysis;
  bitplanes: {
    red: BitPlaneChannel;
    green: BitPlaneChannel;
    blue: BitPlaneChannel;
  };
  chi_square: ChiSquareAnalysis;
  lsb_extraction: LsbExtractionResult;
}

export interface DecodeResponse {
  message: string;
}
