/**
 * Vite statically replaces direct `import.meta.env.*` accesses. Bun's test
 * runner has no import.meta.env object, so every access is guarded.
 */
export function isDevBuild(): boolean {
  try {
    return Boolean(import.meta.env.DEV);
  } catch {
    return false;
  }
}

export function isE2EBuild(): boolean {
  try {
    return import.meta.env.VITE_CALCFLOW_E2E === "true";
  } catch {
    return false;
  }
}

/** Bun/component tests opt in by setting this before services are created. */
export function isLocalTestRuntime(): boolean {
  if ((globalThis as { __CALCFLOW_TEST_MODE__?: boolean }).__CALCFLOW_TEST_MODE__) {
    return true;
  }
  try {
    return Boolean(
      typeof process !== "undefined" &&
        (process.env?.CALCFLOW_TEST === "true" || process.env?.BUN_TEST === "1"),
    );
  } catch {
    return false;
  }
}

/** Test hooks are available in dev and in the dedicated E2E build. */
export function testHooksEnabled(): boolean {
  return isDevBuild() || isE2EBuild() || isLocalTestRuntime();
}

/** Deterministic speech/clipboard adapters for headless verification. */
export function mockServicesEnabled(): boolean {
  return isE2EBuild() || isLocalTestRuntime();
}
