import type { AnalyzeResponse, DecodeResponse } from "./types";

export const API_BASE_URL = "http://localhost:8000";

async function parseError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { detail?: string };
    if (data.detail) {
      return data.detail;
    }
  } catch {
    // Fall back to status text when body is not JSON.
  }
  return `Request failed with status ${response.status}`;
}

export async function analyzeImage(file: File): Promise<AnalyzeResponse> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${API_BASE_URL}/api/analyze`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return (await response.json()) as AnalyzeResponse;
}

export async function encodeImage(
  file: File,
  message: string,
  password?: string
): Promise<Blob> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("message", message);
  if (password) {
    formData.append("password", password);
  }

  const response = await fetch(`${API_BASE_URL}/api/encode`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return await response.blob();
}

export async function encodeFileEof(
  coverFile: File,
  secretFile: File
): Promise<{ blob: Blob; filename: string }> {
  const formData = new FormData();
  formData.append("file", coverFile);
  formData.append("secret_file", secretFile);

  const response = await fetch(`${API_BASE_URL}/api/encode-file`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(await parseError(response));
  }

  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = disposition.match(/filename="([^"]+)"/i);
  const ext = coverFile.name.toLowerCase().endsWith(".png") ? "png" : "jpg";
  const filename = match?.[1] ?? `secret_eof.${ext}`;

  return { blob: await response.blob(), filename };
}

export async function decodeImage(
  file: File,
  password?: string
): Promise<DecodeResponse> {
  const formData = new FormData();
  formData.append("file", file);
  if (password) {
    formData.append("password", password);
  }

  const response = await fetch(`${API_BASE_URL}/api/decode`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return (await response.json()) as DecodeResponse;
}
