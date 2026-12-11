import { type NextRequest } from 'next/server';
import { handlePortalRequest } from '@/admin-portal/server/proxy';
import { ADMIN_MARKETPLACE_SETUP_API } from '@/config/endpoints';

type MarketplaceSetupRouteContext = { params: Promise<{ path?: string[] }> };

async function handleMarketplaceSetupRequest(request: NextRequest, context: MarketplaceSetupRouteContext) {
  const { path = [] } = await context.params;
  return handlePortalRequest(request, { params: Promise.resolve({ path: [ADMIN_MARKETPLACE_SETUP_API.ROOT, ...path] }) });
}

export const GET = handleMarketplaceSetupRequest;
export const POST = handleMarketplaceSetupRequest;
export const PATCH = handleMarketplaceSetupRequest;
export const DELETE = handleMarketplaceSetupRequest;
