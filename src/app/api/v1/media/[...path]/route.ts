import fs from "fs/promises";
import path from "path";
import { NextResponse, type NextRequest } from "next/server";
import { authenticateRequest } from "@/lib/server/auth";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await context.params;
  if (!segments || segments.length === 0) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const joined = segments.join("/");
  if (joined.includes("..")) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  // Never expose original CCTV footage publicly
  if (segments[0] === "footage") {
    const actor = await authenticateRequest(req);
    if (!actor || (actor.role !== "STAFF" && actor.role !== "ADMIN")) {
      return NextResponse.json({ error: "Forbidden: authorised staff only." }, { status: 403 });
    }
  }

  const uploadsRoot = path.resolve(process.cwd(), ".retrace-local", "uploads");
  const fullPath = path.resolve(uploadsRoot, joined);
  if (!fullPath.startsWith(uploadsRoot)) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  try {
    const data = await fs.readFile(fullPath);
    const ext = path.extname(fullPath).toLowerCase();
    const contentType =
      ext === ".mp4"
        ? "video/mp4"
        : ext === ".png"
          ? "image/png"
          : ext === ".jpg" || ext === ".jpeg"
            ? "image/jpeg"
            : "image/webp";

    return new NextResponse(data, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "Media object not found" }, { status: 404 });
  }
}
