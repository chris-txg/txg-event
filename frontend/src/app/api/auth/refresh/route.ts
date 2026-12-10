import { NextRequest, NextResponse } from 'next/server';
import { getServerAuthTokens, setAuthCookies, clearAuthCookies } from '@/lib/auth/cookies';
import { refreshAuthTokens } from '@/lib/auth/token-refresh';
import { validateAuthWrite } from '@/lib/auth/server-session';

export async function POST(request: NextRequest) {
  const invalid = validateAuthWrite(request);
  if (invalid) return invalid;
  const { refresh } = await getServerAuthTokens();
  const tokens = refresh ? await refreshAuthTokens(refresh) : null;
  if (!tokens) return clearAuthCookies(NextResponse.json({ detail: 'Sign in to continue.' }, { status: 401 }));
  return setAuthCookies(NextResponse.json({ message: 'Token rotated successfully' }, { headers: { 'Cache-Control': 'no-store' } }), tokens);
}
