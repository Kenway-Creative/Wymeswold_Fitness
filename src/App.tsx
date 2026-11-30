import { HashRouter, MemoryRouter, Navigate, Route, Routes } from 'react-router-dom';

// The hosted preview runs inside a frame that owns the URL hash, so it routes in memory.
const Router = import.meta.env.VITE_ROUTER === 'memory' ? MemoryRouter : HashRouter;
import { AppProvider, useApp } from './state';
import { Layout } from './components/Layout';
import { Spinner, Toast } from './components/ui';
import { Login, SignUp } from './pages/Login';
import { Home } from './pages/customer/Home';
import { Timetable } from './pages/customer/Timetable';
import { Bookings } from './pages/customer/Bookings';
import { Credits } from './pages/customer/Credits';
import { Profile } from './pages/customer/Profile';
import { AdminDashboard } from './pages/admin/Dashboard';
import { AdminSessions, NewSession } from './pages/admin/Sessions';
import { SessionDetail } from './pages/admin/SessionDetail';
import { AdminCustomers, NewCustomer } from './pages/admin/Customers';
import { CustomerDetail } from './pages/admin/CustomerDetail';
import { AdminCredits } from './pages/admin/CreditsAdmin';
import { ImportCustomers } from './pages/admin/Import';
import { AdminSettings } from './pages/admin/Settings';

function Routed() {
  const { ready, profile, data } = useApp();
  if (!ready || (profile && !data)) return <Spinner />;

  if (!profile) {
    return (
      <Routes>
        <Route path="/signup" element={<SignUp />} />
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }

  if (profile.role === 'admin') {
    return (
      <Routes>
        <Route path="/admin" element={<Layout admin />}>
          <Route index element={<AdminDashboard />} />
          <Route path="sessions" element={<AdminSessions />} />
          <Route path="sessions/new" element={<NewSession />} />
          <Route path="sessions/:id" element={<SessionDetail />} />
          <Route path="customers" element={<AdminCustomers />} />
          <Route path="customers/new" element={<NewCustomer />} />
          <Route path="customers/:id" element={<CustomerDetail />} />
          <Route path="credits" element={<AdminCredits />} />
          <Route path="import" element={<ImportCustomers />} />
          <Route path="settings" element={<AdminSettings />} />
        </Route>
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="timetable" element={<Timetable />} />
        <Route path="bookings" element={<Bookings />} />
        <Route path="credits" element={<Credits />} />
        <Route path="profile" element={<Profile />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Router>
        <Toast />
        <Routed />
      </Router>
    </AppProvider>
  );
}
