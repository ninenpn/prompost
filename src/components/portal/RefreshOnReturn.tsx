"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// The client link is often left open on a phone (or saved to the home screen) for days:
// coming back to it reloads the data, so a Drive link the team just added shows up
// without the client having to pull to refresh.
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    const onShow = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("pageshow", onShow);
    };
  }, [router]);
  return null;
}
