"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Lock,
  Plus,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { SmartLocationPicker } from "@/components/maps/smart-location-picker";
import { uploadReportPhotoToSupabaseStorage } from "@/lib/supabase/storage-client";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ITEM_CATEGORIES } from "@/lib/constants/categories";

const formSchema = z.object({
  category: z.string().min(1),
  itemName: z.string().min(2, "Enter an item name"),
  brand: z.string(),
  model: z.string(),
  primaryColor: z.string().min(2, "Primary colour is required"),
  secondaryColor: z.string(),
  description: z.string().min(10, "Provide at least 10 characters describing the item"),
  distinctiveFeaturesText: z.string(),
  accessoriesText: z.string(),
  locationLabel: z.string().min(2, "Select and confirm a location"),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  approximate: z.boolean(),
  accuracyMeters: z.number().nullable().optional(),
  locationSource: z.enum(["gps", "map_pin", "campus_landmark"]).optional(),
  confirmedByUser: z.boolean(),
  lastSeenDate: z.string().min(1, "Date is required"),
  lastSeenTime: z.string().min(1, "Time is required"),
  contactPreference: z.enum(["in_app", "institutional_desk", "email"]),
});

type FormValues = z.infer<typeof formSchema>;

const LOST_STEPS = [
  { id: 1, title: "What did you lose?", subtitle: "Photo, category & description" },
  { id: 2, title: "Where and when?", subtitle: "Location on map & time" },
  { id: 3, title: "Help us identify it", subtitle: "Brand, colour & private clues" },
  { id: 4, title: "Review and submit", subtitle: "Confirm your report" },
];

export default function ReportLostPage() {
  const router = useRouter();
  const { user, authMode, getAuthHeaders } = useAuth();
  const [step, setStep] = React.useState(1);
  const [clues, setClues] = React.useState<string[]>([""]);
  const [uploadMeta, setUploadMeta] = React.useState<{
    storagePath: string;
    imageUrl: string;
    thumbnailUrl: string;
    sha256: string;
  } | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState(0);
  const [submitting, setSubmitting] = React.useState(false);
  const [createdCaseId, setCreatedCaseId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const todayStr = new Date().toISOString().slice(0, 10);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    trigger,
    getValues,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      category: "Backpacks",
      itemName: "",
      brand: "Unknown",
      model: "Unknown",
      primaryColor: "black",
      secondaryColor: "red",
      description: "",
      distinctiveFeaturesText: "",
      accessoriesText: "",
      locationLabel: "",
      latitude: 0,
      longitude: 0,
      approximate: false,
      accuracyMeters: null,
      locationSource: "campus_landmark",
      confirmedByUser: false,
      lastSeenDate: todayStr,
      lastSeenTime: "11:00",
      contactPreference: "in_app",
    },
  });

  const lat = watch("latitude");
  const lng = watch("longitude");
  const locLabel = watch("locationLabel");
  const approximate = watch("approximate");
  const accuracyMeters = watch("accuracyMeters");
  const locationSource = watch("locationSource");
  const confirmedByUser = watch("confirmedByUser");
  const watchedValues = watch();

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
      if (!res.ok || !data.upload) {
        throw new Error(data.error || "Image upload failed");
      }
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
      const ok = await trigger(["lastSeenDate", "lastSeenTime"]);
      if (!ok) return;
      if (!currentLocationValue) {
        setError("Please detect your location, select a campus landmark, or click the map.");
        return;
      }
      if (!currentLocationValue.confirmedByUser) {
        setError("Please click Confirm Location to verify where your item was last seen.");
        return;
      }
    } else if (step === 3) {
      const ok = await trigger(["primaryColor"]);
      if (!ok) return;
      const cleaned = clues.map((c) => c.trim()).filter((c) => c.length >= 3);
      if (cleaned.length === 0) {
        setError("Add at least one private ownership clue (min 3 characters) to protect your claim.");
        return;
      }
    }
    setStep((s) => Math.min(4, s + 1));
  }

  async function onSubmit(values: FormValues) {
    setError(null);
    const cleanedClues = clues.map((c) => c.trim()).filter((c) => c.length >= 3);
    if (cleanedClues.length === 0) {
      setError("Add at least one private ownership clue (min 3 characters) for verification.");
      setStep(3);
      return;
    }

    setSubmitting(true);
    try {
      const headers = await getAuthHeaders();
      const isoTs = new Date(`${values.lastSeenDate}T${values.lastSeenTime}:00`).toISOString();

      const res = await fetch("/api/v1/reports/lost", {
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
          accessories: values.accessoriesText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          lastSeenLocation: {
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
          lastSeenTimestamp: isoTs,
          contactPreference: values.contactPreference,
          privateOwnershipClues: cleanedClues,
          imageStoragePath: uploadMeta?.storagePath,
          imageUrl: uploadMeta?.imageUrl,
          thumbnailUrl: uploadMeta?.thumbnailUrl,
          imageSha256: uploadMeta?.sha256,
        }),
      });

      const data = (await res.json()) as {
        caseRecord?: { caseId: string };
        error?: string;
      };

      if (!res.ok || !data.caseRecord) {
        throw new Error(data.error || "Failed to save lost report.");
      }

      setCreatedCaseId(data.caseRecord.caseId);
      router.push(`/investigations/${data.caseRecord.caseId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  }

  if (createdCaseId) {
    return (
      <AppShell title="Report Lost" subtitle="Your report is active">
        <Card className="mx-auto max-w-xl">
          <CardContent className="p-8 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2 className="text-xl font-bold text-[#213D37]">Lost Report Submitted</h2>
            <p className="text-sm text-[#546D67]">
              Case <span className="font-mono font-semibold text-[#087578]">{createdCaseId}</span> is
              saved and scanning for candidate matches.
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <Link href={`/investigations/${createdCaseId}`}>
                <Button>Open Case Details</Button>
              </Link>
              <Link href="/dashboard">
                <Button variant="secondary">Back to Dashboard</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  const summary = getValues();

  return (
    <AppShell
      title="Report Lost"
      subtitle="Tell us what went missing in four quick steps."
    >
      <form
        onSubmit={(e) => {
          if (step < 4) {
            e.preventDefault();
            return;
          }
          void handleSubmit(onSubmit)(e);
        }}
        className="mx-auto max-w-4xl space-y-6"
      >
        {/* Progress Stepper */}
        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {LOST_STEPS.map((s) => {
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

        {error && (
          <Alert tone="danger" title="Please Check Your Entry">
            {error}
          </Alert>
        )}

        {/* STEP 1 — What did you lose? */}
        {step === 1 && (
          <Card>
            <CardHeader>
              <CardTitle>Step 1 — What did you lose?</CardTitle>
              <CardDescription>
                Add a photo if you have one, choose a category, and describe the item.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="photo">Item Photograph (optional · JPEG, PNG, WebP)</Label>
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-[#168B8D]/35 bg-white/60 p-4">
                  <UploadCloud className="h-5 w-5 text-[#168B8D]" aria-hidden="true" />
                  <input
                    id="photo"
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
                        alt="Uploaded lost item thumbnail"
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
                <Label htmlFor="category">Item Category</Label>
                <Select id="category" {...register("category")}>
                  {ITEM_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="itemName">Item Name</Label>
                <Input
                  id="itemName"
                  placeholder="e.g., Black Backpack with Red Side Pocket"
                  {...register("itemName")}
                />
                {errors.itemName && (
                  <p className="mt-1 text-xs text-rose-700">{errors.itemName.message}</p>
                )}
              </div>

              <div className="sm:col-span-2">
                <Label htmlFor="description">General Description</Label>
                <Textarea
                  id="description"
                  placeholder="Describe compartments, material, or anything noticeable..."
                  {...register("description")}
                />
                {errors.description && (
                  <p className="mt-1 text-xs text-rose-700">{errors.description.message}</p>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* STEP 2 — Where and when? */}
        {step === 2 && (
          <Card>
            <CardHeader>
              <CardTitle>Step 2 — Where and when?</CardTitle>
              <CardDescription>
                Detect your current location or choose a campus landmark where you last saw it.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <SmartLocationPicker
                mode="lost"
                value={currentLocationValue}
                itemCategory={watchedValues.category}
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

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <Label htmlFor="contactPreference">Contact Preference</Label>
                  <Select id="contactPreference" {...register("contactPreference")}>
                    <option value="in_app">In-App Notification</option>
                    <option value="institutional_desk">Campus Security Desk</option>
                    <option value="email">Verified Email</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="lastSeenDate">Approximate Date</Label>
                  <Input id="lastSeenDate" type="date" {...register("lastSeenDate")} />
                </div>
                <div>
                  <Label htmlFor="lastSeenTime">Approximate Time</Label>
                  <Input id="lastSeenTime" type="time" {...register("lastSeenTime")} />
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* STEP 3 — Help us identify it */}
        {step === 3 && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Step 3 — Help us identify it</CardTitle>
                <CardDescription>
                  Share visible colours, brand, and distinguishing features.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="brand">Brand</Label>
                  <Input id="brand" placeholder="e.g., NorthTrail or Unknown" {...register("brand")} />
                </div>
                <div>
                  <Label htmlFor="model">Model (optional)</Label>
                  <Input id="model" placeholder="e.g., Commuter 24L" {...register("model")} />
                </div>
                <div>
                  <Label htmlFor="primaryColor">Primary Colour</Label>
                  <Input id="primaryColor" placeholder="e.g., black" {...register("primaryColor")} />
                </div>
                <div>
                  <Label htmlFor="secondaryColor">Secondary Colour</Label>
                  <Input id="secondaryColor" placeholder="e.g., red or None" {...register("secondaryColor")} />
                </div>
                <div>
                  <Label htmlFor="distinctiveFeaturesText">
                    Distinctive Public Features (comma-separated)
                  </Label>
                  <Input
                    id="distinctiveFeaturesText"
                    placeholder="white star patch, red side pocket"
                    {...register("distinctiveFeaturesText")}
                  />
                </div>
                <div>
                  <Label htmlFor="accessoriesText">Accessories (comma-separated)</Label>
                  <Input
                    id="accessoriesText"
                    placeholder="carabiner clip, luggage tag"
                    {...register("accessoriesText")}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-[#168B8D]" aria-hidden="true" />
                  Private Ownership Clues (Kept Confidential)
                </CardTitle>
                <CardDescription>
                  Only you and authorised staff can verify these details—never shown publicly or to
                  other users.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {clues.map((clue, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <Input
                      value={clue}
                      aria-label={`Private ownership clue ${idx + 1}`}
                      placeholder="e.g., Yellow smiley sticker inside the front pouch"
                      onChange={(e) => {
                        const next = [...clues];
                        next[idx] = e.target.value;
                        setClues(next);
                      }}
                    />
                    {clues.length > 1 && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Remove clue"
                        onClick={() => setClues((c) => c.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                ))}
                <Button variant="secondary" size="sm" onClick={() => setClues((c) => [...c, ""])}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Another Clue
                </Button>
              </CardContent>
            </Card>
          </div>
        )}

        {/* STEP 4 — Review and Submit */}
        {step === 4 && (
          <Card>
            <CardHeader>
              <CardTitle>Step 4 — Review and Submit</CardTitle>
              <CardDescription>
                Double-check your details. RETRACE will immediately start scanning for matching
                found items.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="grid gap-3 sm:grid-cols-2 rounded-2xl bg-white/80 p-4 border border-white">
                <div>
                  <p className="text-xs text-[#546D67]">Item &amp; Category</p>
                  <p className="font-semibold text-[#213D37]">
                    {watchedValues.itemName} ({summary.category})
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#546D67]">Colours &amp; Brand</p>
                  <p className="font-semibold text-[#213D37]">
                    {summary.primaryColor} / {summary.secondaryColor} · {summary.brand}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#546D67]">Last-Known Location</p>
                  <p className="font-semibold text-[#213D37]">{summary.locationLabel}</p>
                  {typeof summary.accuracyMeters === "number" && (
                    <p className="text-xs text-[#546D67]">
                      GPS accuracy: ~{Math.round(summary.accuracyMeters)}m
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-[#546D67]">Date &amp; Time</p>
                  <p className="font-semibold text-[#213D37]">
                    {summary.lastSeenDate} at {summary.lastSeenTime}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-xs text-[#546D67]">Description</p>
                  <p className="text-[#334B46]">{summary.description}</p>
                </div>
                <div className="sm:col-span-2 flex flex-wrap gap-2">
                  <Badge variant="cyan">
                    {clues.filter((c) => c.trim().length >= 3).length} confidential ownership clue(s)
                  </Badge>
                  {uploadMeta && <Badge variant="emerald">Photograph attached</Badge>}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Navigation Controls */}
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

          {step < 4 ? (
            <Button key="lost-wizard-next" type="button" onClick={() => void goNext()}>
              Next
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          ) : (
            <Button
              key="lost-wizard-submit"
              type="submit"
              size="lg"
              disabled={submitting || uploading}
            >
              {submitting ? "Submitting & Scanning Matches…" : "Submit Lost Report"}
            </Button>
          )}
        </div>
      </form>
    </AppShell>
  );
}
