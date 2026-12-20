import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { RootShell } from '@/app/RootShell';
import { OfficerLayout } from '@/app/OfficerLayout';
import { ManagerLayout } from '@/app/ManagerLayout';
import { BorrowerLayout } from '@/app/BorrowerLayout';
import { ErrorBoundary } from '@/app/ErrorBoundary';
import { Landing } from '@/features/landing/Landing';
import { About } from '@/features/landing/About';
import { NotFound } from '@/features/landing/NotFound';
import { Today } from '@/features/collection/Today';
import { CollectionGrid } from '@/features/collection/CollectionGrid';
import { SyncScreen } from '@/features/sync/SyncScreen';
import { CashScreen } from '@/features/cash/CashScreen';
import { PlanScreen } from '@/features/plan/PlanScreen';
import { Passbook } from '@/features/passbook/Passbook';
import { PrintSlip } from '@/features/passbook/PrintSlip';
import { Lookup } from '@/features/passbook/Lookup';
import { SimPhone } from '@/features/simphone/SimPhone';
import { Dashboard } from '@/features/dashboard/Dashboard';
import { RiskRadar } from '@/features/risk/RiskRadar';
import { GuardScreen } from '@/features/guard/GuardScreen';
import { ConflictsScreen } from '@/features/conflicts/ConflictsScreen';
import { BriefScreen } from '@/features/brief/BriefScreen';
import { DisasterScreen } from '@/features/disaster/DisasterScreen';
import { MessagesScreen } from '@/features/messages/MessagesScreen';
import { ReportsScreen } from '@/features/reports/ReportsScreen';
import { ReplanScreen } from '@/features/replan/ReplanScreen';
import { Login } from '@/features/auth/Login';
import { LiveGate } from '@/app/LiveGate';

export function AppRoutes() {
  return (
    <Routes>
          <Route element={<RootShell />}>
            <Route path="/" element={<Landing />} />
            <Route path="/about-mockup" element={<About />} />
            <Route path="/login" element={<Login />} />
            <Route element={<OfficerLayout />}>
              <Route path="/officer" element={<Today />} />
              <Route path="/officer/centre/:centreId" element={<CollectionGrid />} />
              <Route path="/officer/sync" element={<SyncScreen />} />
              <Route path="/officer/cash" element={<CashScreen />} />
              <Route path="/officer/plan" element={<PlanScreen />} />
            </Route>
            <Route element={<ManagerLayout />}>
              <Route path="/manager" element={<Dashboard />} />
              <Route path="/manager/risk" element={<RiskRadar />} />
              <Route path="/manager/guard" element={<GuardScreen />} />
              <Route path="/manager/conflicts" element={<ConflictsScreen />} />
              <Route path="/manager/brief" element={<BriefScreen />} />
              <Route path="/manager/disaster" element={<DisasterScreen />} />
              <Route path="/manager/messages" element={<MessagesScreen />} />
              <Route path="/manager/reports" element={<ReportsScreen />} />
              <Route path="/manager/replan" element={<ReplanScreen />} />
            </Route>
            <Route element={<BorrowerLayout />}>
              <Route path="/p" element={<Lookup />} />
              <Route path="/p/:token" element={<Passbook />} />
              <Route path="/p/:token/print" element={<PrintSlip />} />
            </Route>
            <Route path="/sim/phone" element={<LiveGate role="any"><SimPhone /></LiveGate>} />
            <Route path="*" element={<NotFound />} />
          </Route>
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      {/* Boundary INSIDE the Router so its fallback can use router links. */}
      <ErrorBoundary>
        <AppRoutes />
      </ErrorBoundary>
    </BrowserRouter>
  );
}
