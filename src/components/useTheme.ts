"use client";

import { useSyncExternalStore } from "react";
import { isDarkTheme, setDarkTheme, subscribeTheme } from "../lib/theme.js";

const lightOnServer = () => false;

export function useTheme() {
  const dark = useSyncExternalStore(subscribeTheme, isDarkTheme, lightOnServer);
  return [dark, setDarkTheme] as const;
}
