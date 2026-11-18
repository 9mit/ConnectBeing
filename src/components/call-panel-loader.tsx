"use client";

import dynamic from "next/dynamic";

export const CallPanel = dynamic(
  () => import("./call-panel").then(module => module.CallPanel),
  { ssr: false },
);
