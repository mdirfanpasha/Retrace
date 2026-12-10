"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

export interface SupabaseStoredImage {
  storagePath: string;
  imageUrl: string;
  thumbnailUrl: string;
  sha256: string;
  mimeType: string;
  byteSize: number;
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const hash = await crypto.subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return `len-${buffer.byteLength}-${Date.now()}`;
}

async function readFileAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === "function") {
    return blob.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error("Failed reading file bytes"));
    reader.readAsArrayBuffer(blob);
  });
}

async function readHeadBytes(file: File, bytes: number): Promise<Uint8Array> {
  const sliced = file.slice(0, bytes);
  if (typeof sliced.arrayBuffer === "function") {
    return new Uint8Array(await sliced.arrayBuffer());
  }
  if (typeof file.arrayBuffer === "function") {
    return new Uint8Array(await file.arrayBuffer()).slice(0, bytes);
  }
  return new Uint8Array(await readFileAsArrayBuffer(sliced));
}

export async function validateClientImageFile(file: File): Promise<void> {
  if (!ALLOWED_IMAGE_MIME.has(file.type)) {
    throw new Error("Unsupported image type. Use JPEG, PNG, or WebP.");
  }
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
    throw new Error("Image file must be between 1 byte and 10 MB.");
  }
  const head = await readHeadBytes(file, 12);
  if (head.length < 12) {
    throw new Error("Image file is truncated or invalid.");
  }
  if (file.type === "image/jpeg" && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
    throw new Error("File content does not match JPEG signature.");
  }
  if (
    file.type === "image/png" &&
    !(head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47)
  ) {
    throw new Error("File content does not match PNG signature.");
  }
  if (
    file.type === "image/webp" &&
    !(
      String.fromCharCode(head[0]!, head[1]!, head[2]!, head[3]!) === "RIFF" &&
      String.fromCharCode(head[8]!, head[9]!, head[10]!, head[11]!) === "WEBP"
    )
  ) {
    throw new Error("File content does not match WebP signature.");
  }
}

export async function validateClientMp4File(file: File): Promise<void> {
  if (file.type !== "video/mp4") {
    throw new Error("Only MP4 video files are permitted.");
  }
  if (file.size === 0 || file.size > MAX_VIDEO_BYTES) {
    throw new Error("MP4 video must be between 1 byte and 100 MB.");
  }
  const head = await readHeadBytes(file, 12);
  if (
    head.length < 12 ||
    String.fromCharCode(head[4]!, head[5]!, head[6]!, head[7]!) !== "ftyp"
  ) {
    throw new Error("File signature is not a valid MP4 container.");
  }
}

/**
 * Uploads a report photo to private bucket `item-images` at:
 * `item-images/{user_id}/{report_id}/{filename}`
 * and generates a short-lived signed URL for authenticated preview.
 */
export async function uploadReportPhotoToSupabaseStorage(
  userId: string,
  file: File,
  reportDraftId = `draft-${Date.now()}`,
  onProgress?: (percent: number) => void
): Promise<SupabaseStoredImage> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    throw new Error("Supabase Storage client is not configured.");
  }

  onProgress?.(10);
  await validateClientImageFile(file);
  const rawBuf = await readFileAsArrayBuffer(file);
  const sha256 = await computeSha256Hex(rawBuf);
  onProgress?.(35);

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 48) || "item-photo.jpg";
  const uniqueName = `${Date.now()}-${safeName}`;
  const storagePath = `${userId}/${reportDraftId}/${uniqueName}`;

  const { error: uploadError } = await supabase.storage
    .from("item-images")
    .upload(storagePath, file, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Supabase Storage upload failed: ${uploadError.message}`);
  }
  onProgress?.(85);

  const { data: signedData, error: signedError } = await supabase.storage
    .from("item-images")
    .createSignedUrl(storagePath, 3600);

  if (signedError || !signedData?.signedUrl) {
    throw new Error(signedError?.message || "Uploaded image but failed to create signed URL.");
  }
  onProgress?.(100);

  return {
    storagePath: `item-images/${storagePath}`,
    imageUrl: signedData.signedUrl,
    thumbnailUrl: signedData.signedUrl,
    sha256,
    mimeType: file.type,
    byteSize: file.size,
  };
}

/**
 * Runs a live authenticated Supabase Storage upload -> signed URL -> delete diagnostic on `item-images`.
 */
export async function runSupabaseStorageDiagnostic(): Promise<{
  ok: boolean;
  detail: string;
}> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    return { ok: false, detail: "Supabase browser client is unconfigured." };
  }

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return { ok: false, detail: "No signed-in Supabase user session." };
  }

  const uid = userData.user.id;
  const objectPath = `${uid}/diagnostics/ping-${Date.now()}.png`;
  const pngBytes = new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0,
    0, 0, 31, 21, 196, 137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10,
    45, 180, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
  ]);

  const { error: uploadErr } = await supabase.storage
    .from("item-images")
    .upload(objectPath, new Blob([pngBytes], { type: "image/png" }), {
      contentType: "image/png",
      upsert: true,
    });
  if (uploadErr) {
    return {
      ok: false,
      detail: `Storage upload rejected: ${uploadErr.message}`,
    };
  }

  const { data: signed, error: signErr } = await supabase.storage
    .from("item-images")
    .createSignedUrl(objectPath, 60);

  const { error: rmErr } = await supabase.storage.from("item-images").remove([objectPath]);

  if (signErr || !signed?.signedUrl) {
    return {
      ok: false,
      detail: signErr?.message || "Failed to create temporary signed URL.",
    };
  }
  if (rmErr) {
    return {
      ok: false,
      detail: `Uploaded and signed URL verified, but cleanup failed: ${rmErr.message}`,
    };
  }

  return {
    ok: true,
    detail: `Uploaded, verified temporary signed URL, and removed item-images/${objectPath}`,
  };
}
