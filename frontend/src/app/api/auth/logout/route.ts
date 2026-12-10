import type { NextRequest } from 'next/server';
import { logoutSharedSession, validateAuthWrite } from '@/lib/auth/server-session';

export async function POST(request: NextRequest) {
  return validateAuthWrite(request) ?? await logoutSharedSession();
}
