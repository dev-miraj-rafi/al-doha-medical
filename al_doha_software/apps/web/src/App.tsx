import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "./lib/authContext";
import { AdminControlLayout } from "./components/layout/AdminControlLayout";
import { AppLayout } from "./components/layout/AppLayout";
import { AccountsPage } from "./pages/AccountsPage";
import {
  AdminBackupsPage,
  AdminConfigPage,
  AdminErrorsPage,
  AdminOverviewPage,
} from "./pages/AdminControlPages";
import { AttachmentManagementPage } from "./pages/AttachmentManagementPage";
import { AuditLogsPage } from "./pages/AuditLogsPage";
import { BridgeManagementPage } from "./pages/BridgeManagementPage";
import { CaseFormPage } from "./pages/CaseFormPage";
import { DashboardPage } from "./pages/DashboardPage";
import { HrPage } from "./pages/HrPage";
import { LoginPage } from "./pages/LoginPage";
import { MasterDataPage } from "./pages/MasterDataPage";
import { PrintReportPage } from "./pages/PrintReportPage";
import { ProfilePage } from "./pages/ProfilePage";
import { ReportListPage } from "./pages/ReportListPage";
import { SaudiFinalPage } from "./pages/SaudiFinalPage";
import { UsersPage } from "./pages/UsersPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-app text-sm text-muted">
        Loading session...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/print/snapshots/:snapshotId"
              element={
                <ProtectedRoute>
                  <PrintReportPage />
                </ProtectedRoute>
              }
            />
            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/" element={<DashboardPage />} />
              <Route path="/patients/new" element={<CaseFormPage />} />
              <Route path="/reports" element={<ReportListPage />} />
              <Route path="/reports/:id/edit" element={<CaseFormPage />} />
              <Route
                path="/attachments/photos"
                element={<AttachmentManagementPage attachmentType="PHOTO" />}
              />
              <Route
                path="/attachments/fingerprints"
                element={<AttachmentManagementPage attachmentType="FINGERPRINT" />}
              />
              <Route
                path="/attachments/xrays"
                element={<AttachmentManagementPage attachmentType="XRAY" />}
              />
              <Route path="/master-data" element={<MasterDataPage />} />
              <Route path="/accounts" element={<AccountsPage />} />
              <Route path="/hr" element={<HrPage />} />
              <Route path="/saudi-final" element={<SaudiFinalPage />} />
              <Route path="/bridge" element={<BridgeManagementPage />} />
              <Route path="/users" element={<UsersPage />} />
              <Route path="/audit-logs" element={<AuditLogsPage />} />
              <Route path="/profile" element={<ProfilePage />} />
            </Route>
            <Route
              path="/admin-control"
              element={
                <ProtectedRoute>
                  <AdminControlLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<AdminOverviewPage />} />
              <Route path="users" element={<UsersPage />} />
              <Route path="master-data" element={<MasterDataPage />} />
              <Route path="bridge" element={<BridgeManagementPage />} />
              <Route path="config" element={<AdminConfigPage />} />
              <Route path="backups" element={<AdminBackupsPage />} />
              <Route path="errors" element={<AdminErrorsPage />} />
              <Route path="audit-logs" element={<AuditLogsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
