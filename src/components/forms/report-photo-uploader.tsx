"use client";

import * as React from "react";
import { UploadCloud } from "lucide-react";
import { uploadReportPhotoToSupabaseStorage } from "@/lib/supabase/storage-client";

export interface ReportUploadedPhotoMeta {
  storagePath: string;
  imageUrl: string;
  thumbnailUrl: string;
  sha256: string;
}

interface ReportPhotoUploaderProps {
  inputId: string;
  label: string;
  previewAlt: string;
  userUid?: string;
  authMode: "supabase" | "local_test";
  getAuthHeaders: () => Promise<Record<string, string>>;
  uploadMeta: ReportUploadedPhotoMeta | null;
  onUploaded: (meta: ReportUploadedPhotoMeta) => void;
  onError: (message: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
}

/**
 * Reusable photo upload widget shared across Lost and Found report wizards.
 * Handles client-side Supabase Storage direct uploads (with magic-byte checks & progress)
 * as well as authenticated `/api/v1/uploads/image` server processing in test mode.
 */
export function ReportPhotoUploader({
  inputId,
  label,
  previewAlt,
  userUid,
  authMode,
  getAuthHeaders,
  uploadMeta,
  onUploaded,
  onError,
  onUploadingChange,
}: ReportPhotoUploaderProps) {
  const [uploading, setUploading] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState(0);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    onUploadingChange?.(true);
    setUploadProgress(0);

    try {
      if (authMode === "supabase" && userUid) {
        const stored = await uploadReportPhotoToSupabaseStorage(userUid, file, undefined, (pct) =>
          setUploadProgress(pct)
        );
        onUploaded({
          storagePath: stored.storagePath,
          imageUrl: stored.imageUrl,
          thumbnailUrl: stored.thumbnailUrl,
          sha256: stored.sha256,
        });
        return;
      }

      const headers = await getAuthHeaders();
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/v1/uploads/image", {
        method: "POST",
        headers,
        body: fd,
      });
      const data = (await res.json()) as {
        upload?: ReportUploadedPhotoMeta;
        error?: string;
      };
      if (!res.ok || !data.upload) {
        throw new Error(data.error || "Image upload failed.");
      }
      onUploaded(data.upload);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
      onUploadingChange?.(false);
    }
  }

  return (
    <div className="sm:col-span-2">
      <label
        htmlFor={inputId}
        className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#4E6660]"
      >
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-[#168B8D]/35 bg-white/60 p-4">
        <UploadCloud className="h-5 w-5 text-[#168B8D]" aria-hidden="true" />
        <input
          id={inputId}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => void handleFileChange(e)}
          className="text-xs text-[#546D67] file:mr-3 file:rounded-xl file:border-0 file:bg-[#D4EEEA] file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-[#087578]"
        />
        {uploading && (
          <div className="flex items-center gap-2" role="status" aria-live="polite">
            <div className="h-2 w-24 overflow-hidden rounded-full bg-[#D4EEEA]">
              <div
                className="h-full bg-[#168B8D] transition-all"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
            <span className="text-xs font-medium text-[#087578]">
              Uploading {uploadProgress > 0 ? `${uploadProgress}%` : "…"}
            </span>
          </div>
        )}
        {uploadMeta && (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={uploadMeta.thumbnailUrl}
              alt={previewAlt}
              className="h-12 w-12 rounded-xl border border-white object-cover shadow-xs"
            />
            <span className="text-xs font-medium text-emerald-700">
              Photo ready ({uploadMeta.sha256.slice(0, 8)}…)
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
