import { createContext, useContext } from 'react';

/**
 * Lets a screen shared between the apps ask the app that hosts it to reload its own
 * data, without importing that app. Dreamer provides its journal reload (DreamsProvider);
 * Lucid provides nothing, so the request is skipped there.
 */
export const HostDataReloadContext = createContext<(() => Promise<void>) | null>(null);

export const useHostDataReload = (): (() => Promise<void>) | null => useContext(HostDataReloadContext);
