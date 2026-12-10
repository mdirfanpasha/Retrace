import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import sharp from "sharp";
import { isLocalTestFallbackAllowed, isSupabaseClientConfigured } from "@/lib/env";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRequestAuthContext } from "@/lib/server/request-context";

const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

export interface StoredImageResult {
  storagePath: string;
  thumbnailPath: string;
  imageUrl: string;
  thumbnailUrl: string;
  sha256: string;
  mimeType: string;
  byteSize: number;
}

export class StorageBackendError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 503, code = "SUPABASE_STORAGE_ERROR") {
    super(message);
    this.name = "StorageBackendError";
    this.status = status;
    this.code = code;
  }
}

export function verifyImageMagicBytes(buffer: Buffer, declaredMime: string): boolean {
  if (buffer.length < 12) return false;
  if (declaredMime === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (declaredMime === "image/png") {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (declaredMime === "image/webp") {
    return (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export function verifyMp4MagicBytes(buffer: Buffer): boolean {
  if (buffer.length < 12) return false;
  return buffer.subarray(4, 8).toString("ascii") === "ftyp";
}

function getActiveSupabaseStorageClient() {
  const ctx = getRequestAuthContext();
  if (ctx?.supabaseClient) return ctx.supabaseClient;
  return getSupabaseAdminClient();
}

export async function createSignedMediaUrl(
  bucket: "item-images" | "camera-footage" | "sighting-evidence" | "avatars",
  objectPath: string,
  expiresInSeconds = 3600
): Promise<string | null> {
  const cleaned = objectPath.startsWith(`${bucket}/`)
    ? objectPath.slice(bucket.length + 1)
    : objectPath;

  const client = getSupabaseAdminClient() ?? getActiveSupabaseStorageClient();
  if (!client) return null;

  const { data } = await client.storage.from(bucket).createSignedUrl(cleaned, expiresInSeconds);
  return data?.signedUrl ?? null;
}

export async function processAndStoreReportImage(
  uid: string,
  fileName: string,
  declaredMime: string,
  rawBuffer: Buffer,
  reportFolder = "pending"
): Promise<StoredImageResult> {
  if (!ALLOWED_IMAGE_MIME.has(declaredMime)) {
    throw new Error("Unsupported image MIME type. Only JPEG, PNG, and WebP are permitted.");
  }
  if (rawBuffer.byteLength === 0 || rawBuffer.byteLength > MAX_IMAGE_BYTES) {
    throw new Error("Image file exceeds 10 MB limit or is empty.");
  }
  if (!verifyImageMagicBytes(rawBuffer, declaredMime)) {
    throw new Error("File signature mismatch: content does not match declared image format.");
  }

  const sha256 = crypto.createHash("sha256").update(rawBuffer).digest("hex");
  const safeExt =
    declaredMime === "image/png" ? "png" : declaredMime === "image/webp" ? "webp" : "jpg";
  const uniqueId = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const sanitizedBase =
    path
      .basename(fileName, path.extname(fileName))
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 32) || "item";

  const optimizedBuffer = await sharp(rawBuffer)
    .rotate()
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 85 })
    .toBuffer();

  const thumbBuffer = await sharp(rawBuffer)
    .rotate()
    .resize({ width: 320, height: 320, fit: "cover" })
    .webp({ quality: 78 })
    .toBuffer();

  // Structured bucket path: item-images/{user_id}/{report_id}/{filename}
  const objectMainPath = `${uid}/${reportFolder}/${uniqueId}-${sanitizedBase}.${safeExt}.webp`;
  const objectThumbPath = `${uid}/${reportFolder}/thumb-${uniqueId}-${sanitizedBase}.webp`;
  const fullStoragePath = `item-images/${objectMainPath}`;
  const fullThumbPath = `item-images/${objectThumbPath}`;

  if (isSupabaseClientConfigured()) {
    const sb = getActiveSupabaseStorageClient();
    if (!sb) {
      throw new StorageBackendError(
        "Supabase Storage client unavailable. Sign in or configure SUPABASE_SECRET_KEY.",
        503,
        "SUPABASE_STORAGE_UNCONFIGURED"
      );
    }

    const [mainUp, thumbUp] = await Promise.all([
      sb.storage.from("item-images").upload(objectMainPath, optimizedBuffer, {
        contentType: "image/webp",
        upsert: false,
      }),
      sb.storage.from("item-images").upload(objectThumbPath, thumbBuffer, {
        contentType: "image/webp",
        upsert: false,
      }),
    ]);

    if (mainUp.error) {
      throw new StorageBackendError(
        `Supabase Storage image upload failed: ${mainUp.error.message}`,
        502,
        "SUPABASE_STORAGE_UPLOAD_FAILED"
      );
    }
    if (thumbUp.error) {
      throw new StorageBackendError(
        `Supabase Storage thumbnail upload failed: ${thumbUp.error.message}`,
        502,
        "SUPABASE_STORAGE_UPLOAD_FAILED"
      );
    }

    const [signedMain, signedThumb] = await Promise.all([
      sb.storage.from("item-images").createSignedUrl(objectMainPath, 7 * 24 * 3600),
      sb.storage.from("item-images").createSignedUrl(objectThumbPath, 7 * 24 * 3600),
    ]);

    return {
      storagePath: fullStoragePath,
      thumbnailPath: fullThumbPath,
      imageUrl: signedMain.data?.signedUrl ?? "",
      thumbnailUrl: signedThumb.data?.signedUrl ?? "",
      sha256,
      mimeType: "image/webp",
      byteSize: optimizedBuffer.byteLength,
    };
  }

  if (!isLocalTestFallbackAllowed()) {
    throw new StorageBackendError(
      "Supabase Storage is not configured. Set NEXT_PUBLIC_SUPABASE_URL and publishable/secret keys.",
      503,
      "SUPABASE_STORAGE_UNCONFIGURED"
    );
  }

  // Test-only isolated local disk store
  const rootDir = path.join(process.cwd(), ".retrace-local", "uploads");
  const fullMain = path.join(rootDir, fullStoragePath);
  const fullThumb = path.join(rootDir, fullThumbPath);
  await fs.mkdir(path.dirname(fullMain), { recursive: true });
  await fs.mkdir(path.dirname(fullThumb), { recursive: true });
  await fs.writeFile(fullMain, optimizedBuffer);
  await fs.writeFile(fullThumb, thumbBuffer);

  return {
    storagePath: fullStoragePath,
    thumbnailPath: fullThumbPath,
    imageUrl: `/api/v1/media/${fullStoragePath}`,
    thumbnailUrl: `/api/v1/media/${fullThumbPath}`,
    sha256,
    mimeType: "image/webp",
    byteSize: optimizedBuffer.byteLength,
  };
}

export async function storeAuthorisedFootage(
  institutionId: string,
  cameraId: string,
  recordingId: string,
  fileName: string,
  declaredMime: string,
  rawBuffer: Buffer
): Promise<{ storagePath: string; sha256: string; byteSize: number }> {
  if (declaredMime !== "video/mp4") {
    throw new Error("Only video/mp4 recordings are permitted.");
  }
  if (rawBuffer.byteLength === 0 || rawBuffer.byteLength > MAX_VIDEO_BYTES) {
    throw new Error("Footage file exceeds 100 MB limit or is empty.");
  }
  if (!verifyMp4MagicBytes(rawBuffer)) {
    throw new Error("Invalid MP4 file signature.");
  }

  const sha256 = crypto.createHash("sha256").update(rawBuffer).digest("hex");
  const sanitized = path
    .basename(fileName)
    .replace(/[^a-zA-Z0-9_.-]/g, "_")
    .slice(0, 48);
  const objectPath = `${institutionId}/${cameraId}/${recordingId}/${Date.now()}-${sanitized}`;
  const fullPathStr = `camera-footage/${objectPath}`;

  if (isSupabaseClientConfigured()) {
    const sb = getActiveSupabaseStorageClient();
    if (!sb) {
      throw new StorageBackendError(
        "Supabase Storage client unavailable for authorised camera footage.",
        503,
        "SUPABASE_STORAGE_UNCONFIGURED"
      );
    }
    const { error } = await sb.storage.from("camera-footage").upload(objectPath, rawBuffer, {
      contentType: "video/mp4",
      upsert: false,
    });
    if (error) {
      throw new StorageBackendError(`Camera footage upload failed: ${error.message}`, 502);
    }
    return { storagePath: fullPathStr, sha256, byteSize: rawBuffer.byteLength };
  }

  if (!isLocalTestFallbackAllowed()) {
    throw new StorageBackendError(
      "Supabase Storage is required for authorised CCTV footage uploads.",
      503,
      "SUPABASE_STORAGE_UNCONFIGURED"
    );
  }

  const fullPath = path.join(process.cwd(), ".retrace-local", "uploads", fullPathStr);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, rawBuffer);
  return { storagePath: fullPathStr, sha256, byteSize: rawBuffer.byteLength };
}

export async function loadStoredReportImageBuffer(storagePath: string): Promise<Buffer | null> {
  if (!storagePath || storagePath.includes("..")) return null;

  if (isSupabaseClientConfigured()) {
    const clean = storagePath.startsWith("item-images/")
      ? storagePath.slice("item-images/".length)
      : storagePath;
    const sb = getSupabaseAdminClient() ?? getActiveSupabaseStorageClient();
    if (sb) {
      const { data, error } = await sb.storage.from("item-images").download(clean);
      if (!error && data) {
        return Buffer.from(await data.arrayBuffer());
      }
    }
    return null;
  }

  if (!isLocalTestFallbackAllowed()) {
    return null;
  }

  try {
    const uploadsRoot = path.resolve(process.cwd(), ".retrace-local", "uploads");
    const fullPath = path.resolve(uploadsRoot, storagePath);
    if (!fullPath.startsWith(uploadsRoot)) return null;
    return await fs.readFile(fullPath);
  } catch {
    return null;
  }
}
