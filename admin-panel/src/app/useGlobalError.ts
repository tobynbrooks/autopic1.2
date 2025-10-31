"use client";

import { useCallback, useState } from "react";

export function useGlobalError() {
  const [capturedError, setCapturedError] = useState<Error | null>(null);

  if (capturedError) {
    throw capturedError;
  }

  return useCallback((err: unknown) => {
    if (err instanceof Error) {
      setCapturedError(err);
      return;
    }

    const wrappedError = new Error("Unexpected error");
    (wrappedError as { cause?: unknown }).cause = err;
    setCapturedError(wrappedError);
  }, []);
}
