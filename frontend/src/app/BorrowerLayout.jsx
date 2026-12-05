import { Outlet } from 'react-router-dom';

/** Borrower-facing: no navigation, single page, always Bangla, larger type. */
export function BorrowerLayout() {
  return (
    <div>
      <main className="mx-auto max-w-4xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
