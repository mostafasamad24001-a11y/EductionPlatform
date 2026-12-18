import { useEffect } from "react";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useInstitutionConfig } from "./use-institution-config";
import {
  applyInstitutionBrandTokens,
  resetInstitutionBrandTokens,
} from "./branding-tokens";

/**
 * Lightweight shell binding between the canonical config query and the
 * application-owned brand custom properties.
 *
 * Rules:
 * - No institution selected / branding query failing => reset, never stale.
 * - Tenant A -> Tenant B => old tokens removed while B loads (no A flash).
 * - Same tenant + background refetch => tokens unchanged (no flash).
 */
export function useInstitutionBranding() {
  const { selectedInstitutionId } = useInstitution();
  const query = useInstitutionConfig();

  const brandData =
    query.data && query.data.institutionId === selectedInstitutionId
      ? query.data.branding
      : null;

  useEffect(() => {
    if (!selectedInstitutionId || !brandData) {
      resetInstitutionBrandTokens();
      return;
    }
    applyInstitutionBrandTokens(brandData.primaryColor, brandData.secondaryColor);
    return () => resetInstitutionBrandTokens();
  }, [brandData, selectedInstitutionId]);

  return query;
}
