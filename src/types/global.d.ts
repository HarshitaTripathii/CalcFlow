import type { CalcFlowTestApi } from "../services/testHooks";

declare global {
  interface Window {
    __CALCFLOW_TEST__?: CalcFlowTestApi;
    __CALCFLOW_TEST_MODE__?: boolean;
  }
}

export {};
