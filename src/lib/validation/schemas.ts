import { z } from "zod";
import { ITEM_CATEGORIES } from "@/lib/constants/categories";

const categoryEnum = z.enum(ITEM_CATEGORIES as unknown as [string, ...string[]]);

export const geoPointSchema = z.object({
  label: z.string().trim().min(2).max(200),
  locationLabel: z.string().trim().min(2).max(200).optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  approximate: z.boolean().default(false),
  accuracyMeters: z.number().min(0).max(100_000).nullable().optional(),
  locationSource: z.enum(["gps", "map_pin", "campus_landmark"]).optional(),
  isApproximate: z.boolean().optional(),
  confirmedByUser: z.boolean().optional(),
});

export const createLostReportSchema = z.object({
  category: categoryEnum,
  itemName: z.string().trim().min(2).max(120),
  brand: z.string().trim().max(80).default("Unknown"),
  model: z.string().trim().max(80).default("Unknown"),
  primaryColor: z.string().trim().min(2).max(40),
  secondaryColor: z.string().trim().max(40).default("None"),
  description: z.string().trim().min(10).max(2000),
  distinctiveFeatures: z.array(z.string().trim().min(1).max(160)).max(15).default([]),
  accessories: z.array(z.string().trim().min(1).max(120)).max(10).default([]),
  lastSeenLocation: geoPointSchema,
  lastSeenTimestamp: z.string().datetime(),
  contactPreference: z.enum(["in_app", "institutional_desk", "email"]).default("in_app"),
  privateOwnershipClues: z.array(z.string().trim().min(3).max(300)).min(1).max(8),
  imageStoragePath: z.string().trim().max(400).optional(),
  imageUrl: z.string().trim().max(1000).optional(),
  thumbnailUrl: z.string().trim().max(1000).optional(),
  imageBase64: z.string().max(6_000_000).optional(),
  imageMimeType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional(),
  imageSha256: z.string().trim().max(128).optional(),
});

export const createFoundReportSchema = z.object({
  category: categoryEnum,
  itemName: z.string().trim().min(2).max(120),
  brand: z.string().trim().max(80).default("Unknown"),
  model: z.string().trim().max(80).default("Unknown"),
  primaryColor: z.string().trim().min(2).max(40),
  secondaryColor: z.string().trim().max(40).default("None"),
  description: z.string().trim().min(10).max(2000),
  distinctiveFeatures: z.array(z.string().trim().min(1).max(160)).max(15).default([]),
  accessories: z.array(z.string().trim().min(1).max(120)).max(10).default([]),
  foundLocation: geoPointSchema,
  foundTimestamp: z.string().datetime(),
  storageLocationPrivate: z.string().trim().min(2).max(200),
  contactPreference: z
    .enum(["in_app", "institutional_desk", "email"])
    .default("institutional_desk"),
  staffReference: z.string().trim().max(120).optional(),
  imageStoragePath: z.string().trim().max(400).optional(),
  imageUrl: z.string().trim().max(1000).optional(),
  thumbnailUrl: z.string().trim().max(1000).optional(),
  imageBase64: z.string().max(6_000_000).optional(),
  imageMimeType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional(),
  imageSha256: z.string().trim().max(128).optional(),
});

export const updateFingerprintSchema = z.object({
  reportType: z.enum(["lost", "found"]),
  reportId: z.string().trim().min(3).max(80),
  primaryColor: z.string().trim().min(1).max(40).optional(),
  secondaryColor: z.string().trim().max(40).optional(),
  brand: z.string().trim().max(80).optional(),
  model: z.string().trim().max(80).optional(),
  visibleFeatures: z.array(z.string().trim().min(1).max(160)).max(20).optional(),
  accessories: z.array(z.string().trim().min(1).max(120)).max(15).optional(),
});

export const matchingWeightsSchema = z
  .object({
    imageSimilarity: z.number().min(0).max(1),
    attributeAndDescription: z.number().min(0).max(1),
    locationCompatibility: z.number().min(0).max(1),
    timeCompatibility: z.number().min(0).max(1),
    distinctiveFeatureAgreement: z.number().min(0).max(1),
  })
  .refine(
    (w) =>
      w.imageSimilarity +
        w.attributeAndDescription +
        w.locationCompatibility +
        w.timeCompatibility +
        w.distinctiveFeatureAgreement >
      0,
    { message: "At least one matching weight must be positive." }
  );

export const runMatchSchema = z.object({
  lostReportId: z.string().trim().min(3).max(80).optional(),
  foundReportId: z.string().trim().min(3).max(80).optional(),
  weights: matchingWeightsSchema.optional(),
});

export const startInvestigationSchema = z.object({
  caseId: z.string().trim().min(3).max(80),
  cameraIds: z.array(z.string().trim().min(2).max(80)).max(20).optional(),
});

export const startVerificationSchema = z.object({
  caseId: z.string().trim().min(3).max(80),
  matchId: z.string().trim().min(3).max(80),
});

export const submitVerificationSchema = z.object({
  verificationId: z.string().trim().min(3).max(80),
  answers: z.record(z.string().trim().min(1).max(80), z.string().trim().min(1).max(500)),
});

export const approveRecoverySchema = z.object({
  caseId: z.string().trim().min(3).max(80),
  matchId: z.string().trim().min(3).max(80),
  approved: z.boolean(),
  collectionLocation: z.string().trim().min(2).max(200),
  scheduledCollectionTime: z.string().datetime().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const handoverRecoverySchema = z.object({
  recoveryId: z.string().trim().min(3).max(80),
  handoverNotes: z.string().trim().max(500).optional(),
});

export const registerCameraSchema = z.object({
  cameraName: z.string().trim().min(2).max(120),
  locationLabel: z.string().trim().min(2).max(200),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  coverageDescription: z.string().trim().min(4).max(400),
  coverageRadiusMeters: z.number().min(5).max(500).default(45),
  authorized: z.boolean().default(true),
  retentionPolicyDays: z.number().int().min(1).max(365).default(30),
});

export const assignRoleSchema = z.object({
  uid: z.string().trim().min(2).max(128),
  role: z.enum(["USER", "STAFF", "ADMIN"]),
});
