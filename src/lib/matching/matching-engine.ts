import { DEFAULT_MATCHING_WEIGHTS } from "@/lib/constants/categories";
import { cosineSimilarity } from "@/lib/ai/visual-embedding-provider";
import { generateCaseId, haversineDistanceMeters } from "@/lib/utils";
import type { CandidateMatch, FoundReport, LostReport, MatchSignals } from "@/types/domain";

export interface MatchingWeights {
  imageSimilarity: number;
  attributeAndDescription: number;
  locationCompatibility: number;
  timeCompatibility: number;
  distinctiveFeatureAgreement: number;
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "with",
  "for",
  "near",
  "lost",
  "found",
  "item",
  "this",
  "that",
  "from",
  "into",
  "small",
  "large",
  "has",
  "have",
  "was",
]);

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0.5;
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) {
    if (b.has(x)) inter++;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

const COLOR_WORDS = new Set([
  "black",
  "white",
  "red",
  "blue",
  "green",
  "yellow",
  "gray",
  "grey",
  "silver",
  "gold",
  "brown",
  "orange",
  "purple",
  "pink",
  "navy",
  "beige",
]);

const SHAPE_MOTIF_WORDS = new Set([
  "star",
  "circle",
  "triangle",
  "square",
  "heart",
  "skull",
  "stripe",
  "striped",
  "checkered",
  "floral",
  "plain",
  "crescent",
  "lightning",
  "eagle",
]);

function normalizeColor(c?: string): string {
  const val = (c || "").trim().toLowerCase();
  if (val === "grey") return "gray";
  if (!val || val === "none" || val === "unknown") return "";
  return val;
}

export function calculateCandidateMatch(
  lost: LostReport,
  found: FoundReport,
  weights: MatchingWeights = DEFAULT_MATCHING_WEIGHTS
): CandidateMatch {
  const now = new Date().toISOString();
  const supportingEvidence: string[] = [];
  const contradictions: string[] = [];
  let contradictionPenalty = 0;

  // 1. Category check
  if (lost.category !== found.category) {
    contradictions.push(`Category mismatch: lost "${lost.category}" vs found "${found.category}".`);
    contradictionPenalty += 45;
  } else {
    supportingEvidence.push(`Category matches: ${lost.category}.`);
  }

  // 2. Image similarity (ONLY from real visual embeddings, never substituted with text)
  const lostVec = lost.visualFingerprint?.embeddingVector;
  const foundVec = found.visualFingerprint?.embeddingVector;
  let imageSimilarity = 0;
  let degradedVisualMode = false;

  if (lostVec && foundVec && lostVec.length > 0 && lostVec.length === foundVec.length) {
    imageSimilarity = Number(cosineSimilarity(lostVec, foundVec).toFixed(3));
    if (imageSimilarity >= 0.78) {
      supportingEvidence.push(
        `High visual embedding similarity (${Math.round(imageSimilarity * 100)}%).`
      );
    } else if (imageSimilarity < 0.45) {
      contradictions.push(
        `Low visual embedding similarity (${Math.round(imageSimilarity * 100)}%).`
      );
    }
  } else {
    degradedVisualMode = true;
    supportingEvidence.push(
      "Visual embedding similarity operating in degraded mode (missing image vector on one or both reports)."
    );
  }

  // 3. Visual attributes & description similarity
  const lostPrimary = normalizeColor(
    lost.visualFingerprint?.primaryColor || lost.publicAttributes.primaryColor
  );
  const foundPrimary = normalizeColor(
    found.visualFingerprint?.primaryColor || found.publicAttributes.primaryColor
  );
  const lostSecondary = normalizeColor(
    lost.visualFingerprint?.secondaryColor || lost.publicAttributes.secondaryColor
  );
  const foundSecondary = normalizeColor(
    found.visualFingerprint?.secondaryColor || found.publicAttributes.secondaryColor
  );

  let attrScore = 0;
  let attrChecks = 0;

  if (lostPrimary && foundPrimary) {
    attrChecks++;
    if (lostPrimary === foundPrimary) {
      attrScore += 1;
      supportingEvidence.push(`Primary color matches (${lostPrimary}).`);
    } else {
      contradictions.push(
        `Primary color conflict: reported ${lostPrimary} vs found ${foundPrimary}.`
      );
      contradictionPenalty += 22;
    }
  }

  if (lostSecondary && foundSecondary) {
    attrChecks++;
    if (lostSecondary === foundSecondary) {
      attrScore += 1;
      supportingEvidence.push(`Secondary color matches (${lostSecondary}).`);
    } else {
      contradictions.push(
        `Secondary color conflict: reported ${lostSecondary} vs found ${foundSecondary}.`
      );
      contradictionPenalty += 20;
    }
  }

  const lostBrand = (lost.publicAttributes.brand || "").trim().toLowerCase();
  const foundBrand = (found.publicAttributes.brand || "").trim().toLowerCase();
  if (lostBrand && foundBrand && lostBrand !== "unknown" && foundBrand !== "unknown") {
    attrChecks++;
    if (lostBrand === foundBrand) {
      attrScore += 1;
      supportingEvidence.push(`Brand matches (${lost.publicAttributes.brand}).`);
    } else {
      contradictions.push(
        `Brand conflict: ${lost.publicAttributes.brand} vs ${found.publicAttributes.brand}.`
      );
      contradictionPenalty += 18;
    }
  }

  const attributeAgreement = Number(
    (attrChecks > 0 ? attrScore / attrChecks : lost.category === found.category ? 0.5 : 0).toFixed(
      3
    )
  );

  const lostDescTokens = tokenize(
    `${lost.publicAttributes.itemName} ${lost.description} ${lost.publicAttributes.distinctiveFeatures.join(" ")}`
  );
  const foundDescTokens = tokenize(
    `${found.publicAttributes.itemName} ${found.description} ${found.publicAttributes.distinctiveFeatures.join(" ")}`
  );
  const descriptionSimilarity = Number(jaccard(lostDescTokens, foundDescTokens).toFixed(3));

  if (descriptionSimilarity >= 0.35) {
    supportingEvidence.push(
      `Description & feature overlap (${Math.round(descriptionSimilarity * 100)}% Jaccard token match).`
    );
  }

  // 4. Distinctive feature agreement & explicit contradiction checks (e.g., red pocket vs blue pocket, star patch missing)
  const lostFeatures = [
    ...(lost.visualFingerprint?.visibleFeatures ?? []),
    ...lost.publicAttributes.distinctiveFeatures,
  ].map((f) => f.toLowerCase());
  const foundFeatures = [
    ...(found.visualFingerprint?.visibleFeatures ?? []),
    ...found.publicAttributes.distinctiveFeatures,
  ].map((f) => f.toLowerCase());

  const lostFeatTokens = tokenize(lostFeatures.join(" "));
  const foundFeatTokens = tokenize(foundFeatures.join(" "));
  const distinctiveFeatureAgreement = Number(jaccard(lostFeatTokens, foundFeatTokens).toFixed(3));

  // Check feature-level contradictions (e.g., "red side pocket" vs "blue side pocket", "white star patch" vs "circle patch" or "no patch")
  const foundAllText = `${found.description} ${foundFeatures.join(" ")}`.toLowerCase();
  for (const feat of lostFeatures) {
    const tokens = [...tokenize(feat)];
    const featColor = tokens.find((t) => COLOR_WORDS.has(t));
    const featMotif = tokens.find((t) => SHAPE_MOTIF_WORDS.has(t));
    const nounTokens = tokens.filter((t) => !COLOR_WORDS.has(t) && !SHAPE_MOTIF_WORDS.has(t));
    if (nounTokens.length > 0 && nounTokens.some((n) => foundAllText.includes(n))) {
      // Found item mentions the same part (e.g. "pocket", "patch", "sticker")
      if (featColor) {
        const conflictingColor = [...COLOR_WORDS].find(
          (c) =>
            c !== featColor &&
            foundFeatures.some((ff) => nounTokens.some((n) => ff.includes(n)) && ff.includes(c))
        );
        if (conflictingColor) {
          contradictions.push(
            `Distinctive feature conflict on "${feat}": found item reports "${conflictingColor}" instead of "${featColor}".`
          );
          contradictionPenalty += 20;
        }
      }
      if (featMotif) {
        const conflictingMotif = [...SHAPE_MOTIF_WORDS].find(
          (m) =>
            m !== featMotif &&
            foundFeatures.some((ff) => nounTokens.some((n) => ff.includes(n)) && ff.includes(m))
        );
        if (conflictingMotif) {
          contradictions.push(
            `Distinctive motif/shape conflict on "${feat}": found item reports "${conflictingMotif}" instead of "${featMotif}".`
          );
          contradictionPenalty += 22;
        }
      }
      if (
        nounTokens.some(
          (n) => foundAllText.includes(`no ${n}`) || foundAllText.includes(`without ${n}`)
        )
      ) {
        contradictions.push(
          `Missing reported feature: "${feat}" explicitly absent in found report.`
        );
        contradictionPenalty += 18;
      }
    }
  }

  if (distinctiveFeatureAgreement >= 0.4 && lostFeatures.length > 0) {
    supportingEvidence.push("Distinctive visual features align between lost and found reports.");
  }

  // 5. Location compatibility via Haversine
  const distanceMeters = haversineDistanceMeters(
    lost.lastSeenLocation.latitude,
    lost.lastSeenLocation.longitude,
    found.foundLocation.latitude,
    found.foundLocation.longitude
  );

  let locationCompatibility = 0;
  if (distanceMeters <= 250) locationCompatibility = 1.0;
  else if (distanceMeters <= 750) locationCompatibility = 0.88;
  else if (distanceMeters <= 2000) locationCompatibility = 0.72;
  else if (distanceMeters <= 5000) locationCompatibility = 0.45;
  else if (distanceMeters <= 20000) locationCompatibility = 0.2;
  else locationCompatibility = 0.05;

  if (distanceMeters <= 2000) {
    supportingEvidence.push(`Found ${distanceMeters}m from last-known location.`);
  } else if (distanceMeters > 10000) {
    contradictions.push(
      `Large spatial gap: ${Math.round(distanceMeters / 1000)} km between reports.`
    );
    contradictionPenalty += 15;
  }

  // 6. Timestamp compatibility
  const lostTimeMs = new Date(lost.lastSeenTimestamp).getTime();
  const foundTimeMs = new Date(found.foundTimestamp).getTime();
  const deltaHours = (foundTimeMs - lostTimeMs) / (1000 * 60 * 60);

  let timeCompatibility = 0;
  if (Number.isNaN(deltaHours)) {
    timeCompatibility = 0.3;
  } else if (deltaHours < -0.25) {
    // Found BEFORE reported lost time (beyond 15 min tolerance)
    timeCompatibility = 0.05;
    contradictions.push(
      `Timestamp contradiction: found ${Math.abs(deltaHours).toFixed(1)}h before reported last-seen time.`
    );
    contradictionPenalty += 25;
  } else if (deltaHours <= 2) {
    timeCompatibility = 1.0;
    supportingEvidence.push(
      `Found ${Math.max(0, Math.round(deltaHours * 60))} minutes after last-seen time.`
    );
  } else if (deltaHours <= 24) {
    timeCompatibility = 0.85;
    supportingEvidence.push(`Found within ${deltaHours.toFixed(1)} hours of loss.`);
  } else if (deltaHours <= 168) {
    timeCompatibility = 0.6;
  } else {
    timeCompatibility = 0.3;
  }

  // Impossible transition check (e.g. > 5km within < 5 minutes)
  if (deltaHours >= 0 && deltaHours < 5 / 60 && distanceMeters > 5000) {
    contradictions.push(
      `Impossible spatial-temporal transition (${distanceMeters}m in ${Math.round(deltaHours * 60)} min).`
    );
    contradictionPenalty += 30;
  }

  // Weighted deterministic score
  const attrAndDesc = attributeAgreement * 0.6 + descriptionSimilarity * 0.4;
  let activeWeightSum =
    weights.attributeAndDescription +
    weights.locationCompatibility +
    weights.timeCompatibility +
    weights.distinctiveFeatureAgreement;

  let weightedSum =
    attrAndDesc * weights.attributeAndDescription +
    locationCompatibility * weights.locationCompatibility +
    timeCompatibility * weights.timeCompatibility +
    distinctiveFeatureAgreement * weights.distinctiveFeatureAgreement;

  if (!degradedVisualMode) {
    activeWeightSum += weights.imageSimilarity;
    weightedSum += imageSimilarity * weights.imageSimilarity;
  }

  const normalizedBase = activeWeightSum > 0 ? (weightedSum / activeWeightSum) * 100 : 0;
  const rankingScore = Math.max(
    0,
    Math.min(100, Math.round(normalizedBase - contradictionPenalty))
  );

  let rankingLabel: CandidateMatch["rankingLabel"] = "Weak Candidate";
  let recommendedAction: CandidateMatch["recommendedAction"] = "MONITOR";
  let status: CandidateMatch["status"] = "PENDING";

  if (contradictions.length > 0 && rankingScore < 45) {
    rankingLabel = "Rejected";
    recommendedAction = "REJECT";
    status = "REJECTED";
  } else if (rankingScore >= 72 && contradictions.length === 0) {
    rankingLabel = "Strong Candidate";
    recommendedAction = "REQUEST_VERIFICATION";
    status = "POTENTIAL_MATCH";
  } else if (rankingScore >= 48) {
    rankingLabel = "Plausible Candidate";
    recommendedAction = "STAFF_REVIEW";
    status = "POTENTIAL_MATCH";
  }

  const signals: MatchSignals = {
    imageSimilarity,
    attributeAgreement,
    descriptionSimilarity,
    locationCompatibility,
    timeCompatibility,
    distinctiveFeatureAgreement,
  };

  return {
    matchId: generateCaseId("MATCH"),
    caseId: lost.caseId,
    lostReportId: lost.reportId,
    foundReportId: found.reportId,
    rankingScore,
    rankingLabel,
    signals,
    supportingEvidence,
    contradictions,
    recommendedAction,
    status,
    degradedVisualMode,
    createdAt: now,
    updatedAt: now,
  };
}

export interface BenchmarkFixture {
  id: string;
  lost: LostReport;
  found: FoundReport;
  expectedMatch: boolean;
}

export interface BenchmarkMetrics {
  datasetSize: number;
  threshold: number;
  truePositives: number;
  falsePositives: number;
  trueNegatives: number;
  falseNegatives: number;
  precision: number;
  recall: number;
  falsePositiveRate: number;
  falseNegativeRate: number;
}

export function evaluateMatchingBenchmark(
  fixtures: BenchmarkFixture[],
  threshold = 55
): BenchmarkMetrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  for (const fx of fixtures) {
    const res = calculateCandidateMatch(fx.lost, fx.found);
    const predictedMatch = res.rankingScore >= threshold && res.recommendedAction !== "REJECT";
    if (fx.expectedMatch && predictedMatch) tp++;
    else if (!fx.expectedMatch && predictedMatch) fp++;
    else if (!fx.expectedMatch && !predictedMatch) tn++;
    else fn++;
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 1;
  const falsePositiveRate = fp + tn > 0 ? fp / (fp + tn) : 0;
  const falseNegativeRate = fn + tp > 0 ? fn / (fn + tp) : 0;

  return {
    datasetSize: fixtures.length,
    threshold,
    truePositives: tp,
    falsePositives: fp,
    trueNegatives: tn,
    falseNegatives: fn,
    precision: Number(precision.toFixed(3)),
    recall: Number(recall.toFixed(3)),
    falsePositiveRate: Number(falsePositiveRate.toFixed(3)),
    falseNegativeRate: Number(falseNegativeRate.toFixed(3)),
  };
}
