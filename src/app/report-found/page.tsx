"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ArrowLeft, ArrowRight, ShieldCheck, UploadCloud } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { SmartLocationPicker } from "@/components/maps/smart-location-picker";
import { uploadReportPhotoToSupabaseStorage } from "@/lib/supabase/storage-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ITEM_CATEGORIES } from "@/lib/constants/categories";

const foundSchema = z.object({
  category: z.string().min(1),
  itemName: z.string().min(2, "Item title is required"),
  brand: z.string(),
  model: z.string(),
  primaryColor: z.string().min(2),
  secondaryColor: z.string(),
  description: z.string().min(10, "Provide at least 10 characters"),
  distinctiveFeaturesText: z.string(),
  locationLabel: z.string().min(2),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  approximate: z.boolean(),
  accuracyMeters: z.number().nullable().optional(),
  locationSource: z.enum(["gps", "map_pin", "campus_landmark"]).optional(),
  confirmedByUser: z.boolean(),
  foundDate: z.string().min(1),
  foundTime: z.string().min(1),
  storageLocationPrivate: z.string().min(2, "Specify where item is currently held"),
  staffReference: z.string(),
  contactPreference: z.enum(["in_app", "institutional_desk", "email"]),
});

type FoundFormValues = z.infer<typeof foundSchema>;

const FOUND_STEPS = [
  { id: 1, title: "What did you find?", subtitle: "Photo & summary" },
  { id: 2, title: "Where & when?", subtitle: "Location & time" },
  { id: 3, title: "Safe custody & submit", subtitle: "Hand-in details" },
];

export default function ReportFoundPage() {
  const router = useRouter();
  const { user, authMode, getAuthHeaders } = useAuth();
  const [step, setStep] = React.useState(1);
  const [uploadMeta, setUploadMeta] = React.useState<{
    storagePath: string;
    imageUrl: string;
    thumbnailUrl: string;
    sha256: string;
  } | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState(0);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const todayStr = new Date().toISOString().slice(0, 10);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    trigger,
    formState: { errors },
  } = useForm<FoundFormValues>({
    resolver: zodResolver(foundSchema),
    defaultValues: {
      category: "Backpacks",
      itemName: "",
      brand: "Unknown",
      model: "Unknown",
      primaryColor: "black",
      secondaryColor: "red",
      description: "",
      distinctiveFeaturesText: "",
      locationLabel: "",
      latitude: 0,
      longitude: 0,
      approximate: false,
      accuracyMeters: null,
      locationSource: "campus_landmark",
      confirmedByUser: false,
      foundDate: todayStr,
      foundTime: "11:25",
      storageLocationPrivate: "Nova Campus Security Desk — Locker B-14",
      staffReference: "",
      contactPreference: "institutional_desk",
    },
  });

  const lat = watch("latitude");
  const lng = watch("longitude");
  const locLabel = watch("locationLabel");
  const approximate = watch("approximate");
  const accuracyMeters = watch("accuracyMeters");
  const locationSource = watch("locationSource");
  const confirmedByUser = watch("confirmedByUser");
  const category = watch("category");

  const currentLocationValue = React.useMemo(
    () =>
      lat !== 0 && lng !== 0 && locLabel
        ? {
            label: locLabel,
            locationLabel: locLabel,
            latitude: lat,
            longitude: lng,
            approximate,
            accuracyMeters: accuracyMeters ?? null,
            locationSource: locationSource ?? ("campus_landmark" as const),
            isApproximate: approximate,
            confirmedByUser,
          }
        : null,
    [lat, lng, locLabel, approximate, accuracyMeters, locationSource, confirmedByUser]
  );

  async function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    setUploadProgress(0);
    try {
      if (authMode === "supabase" && user) {
        const stored = await uploadReportPhotoToSupabaseStorage(
          user.uid,
          file,
          undefined,
          (pct) => setUploadProgress(pct)
        );
        setUploadMeta({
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
        upload?: { storagePath: string; imageUrl: string; thumbnailUrl: string; sha256: string };
        error?: string;
      };
      if (!res.ok || !data.upload) throw new Error(data.error || "Upload failed");
      setUploadMeta(data.upload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function goNext() {
    setError(null);
    if (step === 1) {
      const ok = await trigger(["category", "itemName", "description"]);
      if (!ok) return;
    } else if (step === 2) {
      const ok = await trigger(["foundDate", "foundTime"]);
      if (!ok) return;
      if (!currentLocationValue) {
        setError("Please detect where you found the item, select a landmark, or click the map.");
        return;
      }
      if (!currentLocationValue.confirmedByUser) {
        setError("Please click Confirm Location to verify where the item was found.");
        return;
      }
    }
    setStep((s) => Math.min(3, s + 1));
  }

  async function onSubmit(values: FoundFormValues) {
    setError(null);
    setSubmitting(true);
    try {
      const headers = await getAuthHeaders();
      const isoTs = new Date(`${values.foundDate}T${values.foundTime}:00`).toISOString();

      const res = await fetch("/api/v1/reports/found", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          category: values.category,
          itemName: values.itemName,
          brand: values.brand || "Unknown",
          model: values.model || "Unknown",
          primaryColor: values.primaryColor,
          secondaryColor: values.secondaryColor || "None",
          description: values.description,
          distinctiveFeatures: values.distinctiveFeaturesText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          foundLocation: {
            label: values.locationLabel,
            locationLabel: values.locationLabel,
            latitude: Number(values.latitude),
            longitude: Number(values.longitude),
            approximate: values.approximate,
            accuracyMeters: values.accuracyMeters ?? null,
            locationSource: values.locationSource ?? "campus_landmark",
            isApproximate: values.approximate,
            confirmedByUser: values.confirmedByUser,
          },
          foundTimestamp: isoTs,
          storageLocationPrivate: values.storageLocationPrivate,
          staffReference: values.staffReference || undefined,
          contactPreference: values.contactPreference,
          imageStoragePath: uploadMeta?.storagePath,
          imageUrl: uploadMeta?.imageUrl,
          thumbnailUrl: uploadMeta?.thumbnailUrl,
          imageSha256: uploadMeta?.sha256,
        }),
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to log found report.");

      router.push("/my-found-reports");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell
      title="Report Found"
      subtitle="Help return a found item safely without needing to know the owner's identity."
    >
      <form
        onSubmit={(e) => {
          if (step < 3) {
            e.preventDefault();
            return;
          }
          void handleSubmit(onSubmit)(e);
        }}
        className="mx-auto max-w-4xl space-y-6"
      >
        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="grid grid-cols-3 gap-2.5">
              {FOUND_STEPS.map((s) => {
                const active = step === s.id;
                const done = step > s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => s.id < step && setStep(s.id)}
                    className={`rounded-2xl p-3 text-left transition-all ${
                      active
                        ? "bg-[#168B8D] text-white shadow-sm"
                        : done
                          ? "bg-[#D4EEEA] text-[#087578]"
                          : "bg-white/60 text-[#657C76]"
                    }`}
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider opacity-85">
                      Step {s.id}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold truncate">{s.title}</p>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Alert tone="info" title="Privacy-Protected Reporting">
          Your safe collection location is hidden from other users and visible only to you and
          authorised staff.
        </Alert>

        {error && (
          <Alert tone="danger" title="Submission Error">
            {error}
          </Alert>
        )}

        {step === 1 && (
          <Card>
            <CardHeader>
              <CardTitle>Step 1 — What did you find?</CardTitle>
              <CardDescription>
                Describe what you discovered so RETRACE can compare it against active lost reports.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="foundPhoto">Item Photograph (optional)</Label>
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-[#168B8D]/35 bg-white/60 p-4">
                  <UploadCloud className="h-5 w-5 text-[#168B8D]" aria-hidden="true" />
                  <input
                    id="foundPhoto"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleImageChange(e)}
                    className="text-xs text-[#546D67] file:mr-3 file:rounded-xl file:border-0 file:bg-[#D4EEEA] file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-[#087578]"
                  />
                  {uploading && (
                    <div className="flex items-center gap-2">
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
                        alt="Uploaded found item thumbnail"
                        className="h-12 w-12 rounded-xl border border-white object-cover shadow-xs"
                      />
                      <span className="text-xs font-medium text-emerald-700">
                        Photo ready ({uploadMeta.sha256.slice(0, 8)}…)
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <Label htmlFor="category">Category</Label>
                <Select id="category" {...register("category")}>
                  {ITEM_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="itemName">Item Title</Label>
                <Input id="itemName" placeholder="e.g., Black Backpack" {...register("itemName")} />
                {errors.itemName && (
                  <p className="mt-1 text-xs text-rose-700">{errors.itemName.message}</p>
                )}
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="description">General Description</Label>
                <Textarea id="description" {...register("description")} />
                {errors.description && (
                  <p className="mt-1 text-xs text-rose-700">{errors.description.message}</p>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {step === 2 && (
          <Card>
            <CardHeader>
              <CardTitle>Step 2 — Where and when did you find it?</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <SmartLocationPicker
                mode="found"
                value={currentLocationValue}
                itemCategory={category}
                getAuthHeaders={getAuthHeaders}
                onChange={(next) => {
                  setValue("locationLabel", next.locationLabel || next.label, {
                    shouldValidate: true,
                    shouldDirty: true,
                  });
                  setValue("latitude", next.latitude, { shouldValidate: true, shouldDirty: true });
                  setValue("longitude", next.longitude, { shouldValidate: true, shouldDirty: true });
                  setValue("approximate", Boolean(next.isApproximate ?? next.approximate), {
                    shouldDirty: true,
                  });
                  setValue("accuracyMeters", next.accuracyMeters ?? null, { shouldDirty: true });
                  setValue("locationSource", next.locationSource ?? "campus_landmark", {
                    shouldDirty: true,
                  });
                  setValue("confirmedByUser", Boolean(next.confirmedByUser), { shouldDirty: true });
                }}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="foundDate">Found Date</Label>
                  <Input id="foundDate" type="date" {...register("foundDate")} />
                </div>
                <div>
                  <Label htmlFor="foundTime">Found Time</Label>
                  <Input id="foundTime" type="time" {...register("foundTime")} />
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {step === 3 && (
          <Card>
            <CardHeader>
              <CardTitle>Step 3 — Custody &amp; Identifying Details</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="storageLocationPrivate" className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  Current Storage / Custody Location (Staff-Restricted)
                </Label>
                <Input id="storageLocationPrivate" {...register("storageLocationPrivate")} />
              </div>
              <div>
                <Label htmlFor="primaryColor">Primary Colour</Label>
                <Input id="primaryColor" {...register("primaryColor")} />
              </div>
              <div>
                <Label htmlFor="secondaryColor">Secondary Colour</Label>
                <Input id="secondaryColor" {...register("secondaryColor")} />
              </div>
              <div>
                <Label htmlFor="brand">Brand (when known)</Label>
                <Input id="brand" {...register("brand")} />
              </div>
              <div>
                <Label htmlFor="distinctiveFeaturesText">
                  Distinctive Visible Features (comma-separated)
                </Label>
                <Input
                  id="distinctiveFeaturesText"
                  placeholder="white star patch, red side pocket"
                  {...register("distinctiveFeaturesText")}
                />
              </div>
              <div>
                <Label htmlFor="staffReference">Institution / Staff Reference (optional)</Label>
                <Input id="staffReference" placeholder="e.g., SEC-LOG-402" {...register("staffReference")} />
              </div>
              <div>
                <Label htmlFor="contactPreference">Contact Preference</Label>
                <Select id="contactPreference" {...register("contactPreference")}>
                  <option value="institutional_desk">Institutional Security Desk</option>
                  <option value="in_app">In-App Relay</option>
                  <option value="email">Verified Email</option>
                </Select>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="flex items-center justify-between gap-3">
          {step > 1 ? (
            <Button variant="secondary" onClick={() => setStep((s) => s - 1)}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => router.back()}>
              Cancel
            </Button>
          )}

          {step < 3 ? (
            <Button key="found-wizard-next" type="button" onClick={() => void goNext()}>
              Next
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          ) : (
            <Button
              key="found-wizard-submit"
              type="submit"
              size="lg"
              disabled={submitting || uploading}
            >
              {submitting ? "Saving & Checking Matches…" : "Submit Found Report"}
            </Button>
          )}
        </div>
      </form>
    </AppShell>
  );
}
