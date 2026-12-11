import { NextResponse } from 'next/server';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '/txgevent';

export function redirectPortalPage(request: Request, pathname: string) {
  const destination = new URL(request.url);
  destination.pathname = `${basePath}${pathname}`;
  return NextResponse.redirect(destination);
}
