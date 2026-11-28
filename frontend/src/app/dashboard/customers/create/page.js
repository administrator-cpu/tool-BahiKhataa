"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Adding now happens in a side panel over the dashboard; keep this route working for old links.
export default function CreateCustomerPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/dashboard?add=customer");
  }, [router]);
  return null;
}
