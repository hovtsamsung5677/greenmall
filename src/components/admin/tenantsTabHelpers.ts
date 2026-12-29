import type { ApiTenant } from '@api/types';

export type AdminTenantForm = {
  name: string;
  legalName: string;
  description: string;
  phone: string;
  email: string;
  website: string;
  logoAssetId: string;
  isActive: boolean;
};

export function tenantToForm(tenant: ApiTenant): AdminTenantForm {
  return {
    name: tenant.name,
    legalName: tenant.legalName ?? '',
    description: tenant.description ?? '',
    phone: tenant.phone ?? '',
    email: tenant.email ?? '',
    website: tenant.website ?? '',
    logoAssetId: tenant.logoAsset?.id ?? '',
    isActive: tenant.isActive,
  };
}

export const emptyTenantForm: AdminTenantForm = {
  name: '',
  legalName: '',
  description: '',
  phone: '',
  email: '',
  website: '',
  logoAssetId: '',
  isActive: true,
};
