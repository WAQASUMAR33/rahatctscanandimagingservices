'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '@/services/api';

const DEFAULT_BRANDING = {
  hospital_name: 'Rahat CT Scan & Imaging Services',
  tagline: 'Diagnostic Imaging & Radiology Suite',
  phone_primary: '',
  phone_secondary: '',
  email: '',
  website: '',
  address: '',
  registration_no: '',
  receipt_header_note: '',
  receipt_footer_note: '',
  logo_url: '',
};

const CACHE_KEY = 'rcsc_branding_cache_v1';
const BrandingContext = createContext(null);

export function BrandingProvider({ children }) {
  const [branding, setBrandingState] = useState(DEFAULT_BRANDING);

  const setBranding = useCallback((next) => {
    if (!next || typeof next !== 'object') return;
    setBrandingState((prev) => {
      const merged = { ...prev, ...next };
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(merged));
      } catch {
        // ignore storage errors
      }
      return merged;
    });
  }, []);

  const refreshBranding = useCallback(async () => {
    try {
      const res = await api.get('/branding');
      if (res.data?.branding) {
        setBranding(res.data.branding);
      }
    } catch {
      // keep cached/default branding silently
    }
  }, [setBranding]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw);
        if (cached && typeof cached === 'object') {
          setBrandingState((prev) => ({ ...prev, ...cached }));
        }
      }
    } catch {
      // ignore
    }
    refreshBranding();
  }, [refreshBranding]);

  useEffect(() => {
    if (typeof document !== 'undefined' && branding?.hospital_name) {
      document.title = branding.tagline
        ? `${branding.hospital_name} — ${branding.tagline}`
        : branding.hospital_name;
    }
  }, [branding?.hospital_name, branding?.tagline]);

  return (
    <BrandingContext.Provider value={{ branding, setBranding, refreshBranding }}>
      {children}
    </BrandingContext.Provider>
  );
}

export function useBranding() {
  const ctx = useContext(BrandingContext);
  if (!ctx) {
    return {
      branding: DEFAULT_BRANDING,
      setBranding: () => {},
      refreshBranding: async () => {},
    };
  }
  return ctx;
}
