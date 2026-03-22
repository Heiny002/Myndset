import { type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';

export async function middleware(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/dashboard/:path*',
    '/questionnaire/:path*',
    '/settings/:path*',
    '/auth/:path*',
    '/api/admin/:path*',
    '/api/user/:path*',
    '/api/questionnaire/:path*',
    '/api/stripe/:path*',
  ],
};
