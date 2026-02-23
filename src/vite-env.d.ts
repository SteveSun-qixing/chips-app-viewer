/// <reference types="vite/client" />

import type { ChipsBridgeAPI } from '@/types/bridge';

declare global {
  interface Window {
    chips: ChipsBridgeAPI;
  }
}

export {};
