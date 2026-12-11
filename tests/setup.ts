import { GlobalRegistrator } from "@happy-dom/global-registrator";

(globalThis as { __CALCFLOW_TEST_MODE__?: boolean }).__CALCFLOW_TEST_MODE__ = true;

if (!GlobalRegistrator.isRegistered) {
  GlobalRegistrator.register({
    url: "http://localhost/",
    settings: { handleDisabledFileLoadingAsSuccess: true },
  });
}

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { afterEach, beforeEach } = await import("bun:test");
const { cleanup } = await import("@testing-library/react");
const { resetSpeechServiceForTests } = await import("../src/services/speech");
const { resetClipboardServiceForTests } = await import("../src/services/clipboard");

beforeEach(() => {
  (globalThis as { __CALCFLOW_TEST_MODE__?: boolean }).__CALCFLOW_TEST_MODE__ = true;
  window.localStorage.clear();
  resetSpeechServiceForTests();
  resetClipboardServiceForTests();
});

afterEach(() => {
  cleanup();
  resetSpeechServiceForTests();
  resetClipboardServiceForTests();
});
