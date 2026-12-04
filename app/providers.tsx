"use client";

import { RouterProvider } from "@heroui/react";
import { useRouter } from "next/navigation";

// HeroUI components with an `href` (e.g. Dropdown.Item) navigate with a plain
// browser page load by default. RouterProvider hands those clicks to Next's
// router instead, so they behave like <Link>: no full reload, state kept.
export default function Providers({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  return (
    <RouterProvider navigate={(path) => router.push(path)}>
      {children}
    </RouterProvider>
  );
}
