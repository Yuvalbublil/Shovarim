import { HashRouter, Navigate, Route, Routes } from 'react-router';
import { getSession } from './api/session.ts';
import { Layout } from './components/Layout.tsx';
import { GmailImport } from './pages/GmailImport.tsx';
import { Join } from './pages/Join.tsx';
import { MonthlyGoals } from './pages/MonthlyGoals.tsx';
import { People } from './pages/People.tsx';
import { Settings } from './pages/Settings.tsx';
import { Types } from './pages/Types.tsx';
import { VoucherDetail } from './pages/VoucherDetail.tsx';
import { VoucherForm } from './pages/VoucherForm.tsx';
import { Wallet } from './pages/Wallet.tsx';
import { Welcome } from './pages/Welcome.tsx';

function SignedIn() {
  return getSession() ? <Layout /> : <Welcome />;
}

export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/join" element={<Join />} />
        <Route element={<SignedIn />}>
          <Route index element={<Wallet />} />
          <Route path="v/:id" element={<VoucherDetail />} />
          <Route path="v/:id/edit" element={<VoucherForm key="edit" mode="edit" />} />
          <Route path="new" element={<VoucherForm key="new" mode="new" />} />
          <Route path="types" element={<Types />} />
          <Route path="settings" element={<Settings />} />
          <Route path="people" element={<People />} />
          <Route path="import" element={<GmailImport />} />
          <Route path="monthly" element={<MonthlyGoals />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
