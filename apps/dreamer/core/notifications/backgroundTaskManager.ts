// Only Android starts a headless task for a reminder reply. On iOS even
// importing expo-task-manager at runtime would try to load its absent pod.
export const taskManager: typeof import('expo-task-manager') | null = null;
