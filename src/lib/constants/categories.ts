import type { CaseStatus, ItemCategory } from "@/types/domain";

export const ITEM_CATEGORIES = [
  "Bags",
  "Backpacks",
  "Smartphones",
  "Laptops",
  "Wallets",
  "Jewellery",
  "Watches",
  "Identity cards",
  "Books",
  "Keys",
  "Headphones",
  "Other accessories",
] as const satisfies readonly ItemCategory[];

export const DEFAULT_MATCHING_WEIGHTS = {
  imageSimilarity: 0.35,
  attributeAndDescription: 0.25,
  locationCompatibility: 0.2,
  timeCompatibility: 0.1,
  distinctiveFeatureAgreement: 0.1,
} as const;

export const CASE_STATUS_META: Record<
  CaseStatus,
  {
    label: string;
    description: string;
    tone: "neutral" | "cyan" | "amber" | "emerald" | "danger" | "violet";
  }
> = {
  PENDING: {
    label: "Searching",
    description: "Report saved; RETRACE is scanning for matching found items.",
    tone: "neutral",
  },
  POTENTIAL_MATCH: {
    label: "Possible Match",
    description: "Candidate found items identified with matching evidence.",
    tone: "cyan",
  },
  VERIFICATION_REQUIRED: {
    label: "Verification Required",
    description: "Answer a quick ownership check to confirm this item is yours.",
    tone: "amber",
  },
  VERIFIED: {
    label: "Verified",
    description: "Ownership confirmed; awaiting authorised staff pickup approval.",
    tone: "violet",
  },
  REJECTED: {
    label: "Rejected",
    description: "Candidate match or claim did not match ownership details.",
    tone: "danger",
  },
  RECOVERED: {
    label: "Recovered",
    description: "Item returned and confirmed by authorised staff.",
    tone: "emerald",
  },
  CLOSED: {
    label: "Closed",
    description: "Case resolved and archived.",
    tone: "emerald",
  },
};
