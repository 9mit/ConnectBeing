"use client";

import dynamic from "next/dynamic";

export const VirtualRoom = dynamic(
  () => import("./VirtualRoom").then(module => module.VirtualRoom),
  { ssr: false },
);
