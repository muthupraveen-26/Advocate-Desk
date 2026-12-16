'use client';

import Link from 'next/link';

/**
 * Legacy administrator route inside the advocate application.
 *
 * This page is intentionally inert: there is no Admin Portal link here and no
 * redirect into administrator routes. Administration lives only in the
 * separate, role-protected Admin Portal, and the server decides access.
 */
export default function LegacyAdminTemplatesPage() {
  return (
    <div style={{ maxWidth: 560, margin: '60px auto', textAlign: 'center' }}>
      <h1 style={{ marginBottom: 10 }}>Page not available</h1>
      <p style={{ color: 'var(--text-muted)', marginBottom: 20 }}>
        This section is not part of the advocate workspace. Administrator tools
        are not accessible from the advocate portal.
      </p>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
        <Link href="/dashboard/templates" className="btn btn-secondary">
          Back to templates
        </Link>
      </div>
    </div>
  );
}
