import fs from "fs/promises";
import path from "path";
import { isLocalTestFallbackAllowed } from "@/lib/env";
import { SupabasePersistenceError } from "@/lib/server/errors";
import type {
  AgentRunRecord,
  AuditLogEntry,
  CameraRecord,
  CameraRecording,
  CandidateMatch,
  CaseRecord,
  FoundReport,
  Institution,
  LostReport,
  NotificationItem,
  PrivateEvidence,
  RecoveryRecord,
  SightingRecord,
  UserProfile,
  VerificationSession,
} from "@/types/domain";

export interface LocalStoreState {
  users: Record<string, UserProfile>;
  institutions: Record<string, Institution>;
  lostReports: Record<string, LostReport>;
  foundReports: Record<string, FoundReport>;
  privateEvidence: Record<string, PrivateEvidence>;
  candidateMatches: Record<string, CandidateMatch>;
  cameraRegistry: Record<string, CameraRecord>;
  cameraRecordings: Record<string, CameraRecording>;
  sightings: Record<string, SightingRecord>;
  cases: Record<string, CaseRecord>;
  agentRuns: Record<string, AgentRunRecord>;
  notifications: Record<string, NotificationItem[]>;
  verifications: Record<string, VerificationSession>;
  recoveryRecords: Record<string, RecoveryRecord>;
  auditLogs: AuditLogEntry[];
  embeddingCache: Record<
    string,
    { vector: number[]; modelIdentifier: string; embeddingVersion: string; createdAt: string }
  >;
}

export const EMPTY_LOCAL_STORE: LocalStoreState = {
  users: {},
  institutions: {},
  lostReports: {},
  foundReports: {},
  privateEvidence: {},
  candidateMatches: {},
  cameraRegistry: {},
  cameraRecordings: {},
  sightings: {},
  cases: {},
  agentRuns: {},
  notifications: {},
  verifications: {},
  recoveryRecords: {},
  auditLogs: [],
  embeddingCache: {},
};

const STORE_PATH = path.join(process.cwd(), ".retrace-local", "store.json");
let writeQueue: Promise<unknown> = Promise.resolve();

function assertLocalFallbackAllowed(operation: string): void {
  if (!isLocalTestFallbackAllowed()) {
    throw new SupabasePersistenceError(
      `Supabase configuration required for operation '${operation}'. Silent local JSON fallback is disabled.`,
      503,
      "SUPABASE_UNCONFIGURED"
    );
  }
}

export async function readLocalStore(operation: string): Promise<LocalStoreState> {
  assertLocalFallbackAllowed(operation);
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<LocalStoreState> & {
      recoveries?: Record<string, RecoveryRecord>;
    };
    return {
      ...EMPTY_LOCAL_STORE,
      ...parsed,
      recoveryRecords: parsed.recoveryRecords ?? parsed.recoveries ?? {},
      auditLogs: parsed.auditLogs ?? [],
      embeddingCache: parsed.embeddingCache ?? {},
    };
  } catch {
    return structuredClone(EMPTY_LOCAL_STORE);
  }
}

export async function mutateLocalStore<T>(
  operation: string,
  fn: (state: LocalStoreState) => T | Promise<T>
): Promise<T> {
  assertLocalFallbackAllowed(operation);
  const run = writeQueue.then(async () => {
    const state = await readLocalStore(operation);
    const result = await fn(state);
    await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
    await fs.writeFile(STORE_PATH, JSON.stringify(state, null, 2), "utf8");
    return result;
  });
  writeQueue = run.catch(() => undefined);
  return run;
}
