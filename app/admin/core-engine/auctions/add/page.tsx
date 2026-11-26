"use client";

import { useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function AuctionAddRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("eventType", "non-match");
    router.replace(`/admin/core-engine/matches/add?${params.toString()}`);
  }, [router, searchParams]);

  return (
    <div className="min-h-[50vh] flex items-center justify-center text-gray-400 text-xs">
      Redirecting to unified Event Setup form...
    </div>
  );
}

export default function AddAuctionRedirectPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Loading Event Form...</div>}>
      <AuctionAddRedirect />
    </Suspense>
  );
}
