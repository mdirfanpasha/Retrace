import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { processAndStoreReportImage } from "@/lib/server/storage";

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  const rl = checkRateLimit(`upload:${auth.actor.uid}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Upload rate limit exceeded." }, { status: 429 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
      return NextResponse.json({ error: "Missing image file field 'file'." }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const fileName = "name" in file && typeof file.name === "string" ? file.name : "upload.png";
    const stored = await processAndStoreReportImage(auth.actor.uid, fileName, file.type, buffer);

    return NextResponse.json({ upload: stored }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Image upload failed." },
      { status: 400 }
    );
  }
}
