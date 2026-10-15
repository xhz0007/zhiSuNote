import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../lib/api';

export interface BrandingData {
  orgId: string | null;
  brandName: string;
  brandLogoUrl: string | null;
  isCustom: boolean;
  updatedAt: string | null;
}

interface BrandingContextType extends BrandingData {
  isLoading: boolean;
  refreshBranding: () => Promise<void>;
  updateLocalBranding: (data: Partial<BrandingData>) => void;
}

const DEFAULT_BRAND_NAME = '知序';
const DEFAULT_BRAND_SUBTITLE = '企业知识库';

const defaultState: BrandingData = {
  orgId: null,
  brandName: DEFAULT_BRAND_NAME,
  brandLogoUrl: null,
  isCustom: false,
  updatedAt: null,
};

const BrandingContext = createContext<BrandingContextType>({
  ...defaultState,
  isLoading: false,
  refreshBranding: async () => {},
  updateLocalBranding: () => {},
});

export const BrandingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [branding, setBranding] = useState<BrandingData>(defaultState);
  const [isLoading, setIsLoading] = useState(false);

  const refreshBranding = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await api.branding.get();
      if (data && data.brandName) {
        setBranding({
          orgId: data.orgId,
          brandName: data.brandName || DEFAULT_BRAND_NAME,
          brandLogoUrl: data.brandLogoUrl,
          isCustom: data.isCustom,
          updatedAt: data.updatedAt,
        });
      }
    } catch {
      // Fallback silently to factory defaults
    } finally {
      setIsLoading(false);
    }
  }, []);

  const updateLocalBranding = useCallback((data: Partial<BrandingData>) => {
    setBranding((prev) => ({
      ...prev,
      ...data,
      brandName: data.brandName !== undefined ? (data.brandName || DEFAULT_BRAND_NAME) : prev.brandName,
    }));
  }, []);

  useEffect(() => {
    refreshBranding();
  }, [refreshBranding]);

  // Dynamically update document title based on effective brand
  useEffect(() => {
    const title = branding.brandName || DEFAULT_BRAND_NAME;
    document.title = `${title} - ${DEFAULT_BRAND_SUBTITLE}`;
  }, [branding.brandName]);

  return (
    <BrandingContext.Provider
      value={{
        ...branding,
        isLoading,
        refreshBranding,
        updateLocalBranding,
      }}
    >
      {children}
    </BrandingContext.Provider>
  );
};

export const useBranding = () => useContext(BrandingContext);
