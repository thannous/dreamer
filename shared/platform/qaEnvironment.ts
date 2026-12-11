export type QaEnvironment = 'mock' | 'real';

let startupEnvironment: QaEnvironment | undefined;

export function setQaStartupEnvironment(environment: QaEnvironment) {
  if (__DEV__) startupEnvironment = environment;
}

export function getQaStartupEnvironment() {
  return startupEnvironment;
}
