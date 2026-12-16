import { redirect } from 'next/navigation';

/**
 * Phase 5 — Finance is no longer an advocate-facing area.
 *
 * Advocates only track a simple PENDING/RECEIVED fee status per client and
 * case. Detailed accounting stays available to administrators through the
 * Admin Portal and existing finance APIs; historical records are untouched.
 * This route is kept as a redirect so old bookmarks do not break.
 */
export default function FinancePage() {
  redirect('/dashboard');
}
