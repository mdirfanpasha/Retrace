import Link from "next/link";
import { Compass } from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col text-[#334B46]">
      <Navbar />
      <main id="main-content" className="flex flex-1 items-center justify-center px-4 py-12">
        <Card className="w-full max-w-md text-center">
          <CardContent className="space-y-4 p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#D4EEEA] text-[#087578]">
              <Compass className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-bold text-[#213D37]">Page Not Found</h1>
            <p className="text-sm text-[#546D67]">
              The RETRACE page or case reference you requested could not be found.
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <Link href="/">
                <Button>Home</Button>
              </Link>
              <Link href="/demo">
                <Button variant="secondary">Explore Live Demo</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>
      <Footer />
    </div>
  );
}
