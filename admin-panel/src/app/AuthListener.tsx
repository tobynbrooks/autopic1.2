'use client';

import { useEffect } from 'react';
import { getBackendClient } from '@/lib/api';
export default function AuthListener() {
  useEffect(() => {
    const backend = getBackendClient();
    return backend.modules.auth.startAuthListener();
  }, []);

  return null;
}
