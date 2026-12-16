import { Suspense } from 'react';
import DashboardShell from './dashboard-shell';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="loading-page">
          <div className="spinner" />
        </div>
      }
    >
      <DashboardShell>{children}</DashboardShell>
    </Suspense>
  );
}
