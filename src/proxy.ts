import { NextResponse, type NextRequest } from 'next/server';
import { AccessError, accessResponse, authorizeRequest } from '@/lib/app-access.mjs';

export function proxy(request: NextRequest) {
  try {
    authorizeRequest(request);
    const response = NextResponse.next();
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    response.headers.set('X-Frame-Options', 'DENY');
    response.headers.set('Referrer-Policy', 'no-referrer');
    response.headers.set('X-Content-Type-Options', 'nosniff');
    return response;
  } catch (error) {
    if (error instanceof AccessError) return accessResponse(error);
    throw error;
  }
}

export const config = { matcher: ['/((?!_next/static|_next/image).*)'] };
