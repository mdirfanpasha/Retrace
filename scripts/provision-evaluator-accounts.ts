/**
 * Provision least-privilege Supabase evaluator accounts (USER + STAFF only; never ADMIN).
 *
 * Passwords are read from environment variables (`EVALUATOR_USER_PASSWORD`,
 * `EVALUATOR_STAFF_PASSWORD`) or generated securely at runtime — never hardcoded in source control.
 *
 * Usage:
 *   npx tsx --env-file=.env scripts/provision-evaluator-accounts.ts
 */
import crypto from "node:crypto";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

async function ensureEvaluatorAccount(params: {
  email: string;
  password: string;
  fullName: string;
  role: "user" | "staff";
  institutionId: string;
}) {
  const admin = getSupabaseAdminClient();
  if (!admin) throw new Error("SUPABASE_SECRET_KEY required.");

  const { data: listed } = await admin.auth.admin.listUsers({ perPage: 200 });
  const existing = (listed?.users ?? []).find(
    (u) => u.email?.toLowerCase() === params.email.toLowerCase()
  );

  let uid = existing?.id;
  if (!uid) {
    const { data, error } = await admin.auth.admin.createUser({
      email: params.email,
      password: params.password,
      email_confirm: true,
      user_metadata: { full_name: params.fullName },
      app_metadata: { role: params.role },
    });
    if (error || !data.user) {
      throw new Error(`Failed creating ${params.email}: ${error?.message}`);
    }
    uid = data.user.id;
  } else {
    await admin.auth.admin.updateUserById(uid, {
      password: params.password,
      app_metadata: { role: params.role },
    });
  }

  await admin.from("profiles").upsert({
    id: uid,
    full_name: params.fullName,
    email: params.email,
    role: params.role,
    institution_id: params.institutionId,
  });

  return uid;
}

async function main() {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY.");
    process.exit(1);
  }

  const { data: inst } = await admin
    .from("institutions")
    .select("id")
    .eq("slug", "nova-campus")
    .maybeSingle();

  if (!inst?.id) {
    console.error("Nova Campus institution missing. Run supabase/migrations & seed.sql first.");
    process.exit(1);
  }

  const userEmail = process.env.EVALUATOR_USER_EMAIL || "evaluator-user@nova-campus-demo.example";
  const staffEmail = process.env.EVALUATOR_STAFF_EMAIL || "evaluator-staff@nova-campus-demo.example";
  const userPassword =
    process.env.EVALUATOR_USER_PASSWORD || `EvalU!${crypto.randomBytes(8).toString("hex")}`;
  const staffPassword =
    process.env.EVALUATOR_STAFF_PASSWORD || `EvalS!${crypto.randomBytes(8).toString("hex")}`;

  await ensureEvaluatorAccount({
    email: userEmail,
    password: userPassword,
    fullName: "Evaluator User (Demo Reviewer)",
    role: "user",
    institutionId: inst.id,
  });

  await ensureEvaluatorAccount({
    email: staffEmail,
    password: staffPassword,
    fullName: "Evaluator Staff (Demo Reviewer)",
    role: "staff",
    institutionId: inst.id,
  });

  console.log("Provisioned least-privilege evaluator accounts (USER and STAFF only, no ADMIN):");
  console.log(`- USER : ${userEmail} (password set from env or generated locally)`);
  console.log(`- STAFF: ${staffEmail} (password set from env or generated locally)`);
}

void main();
