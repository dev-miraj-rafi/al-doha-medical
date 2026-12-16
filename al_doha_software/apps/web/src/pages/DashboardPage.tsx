import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { PERMISSIONS } from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Badge, Button, Card } from "../components/ui/Primitives";

interface DashboardSummary {
  todaysReports: number;
  thisMonthReports: number;
  totalReports: number;
  pendingReports: number;
  deliveredReports: number;
  attachmentsPending: number;
  bridgeStatus: string;
  bridgePendingUploads?: number;
  systemHealth: {
    api: string;
    db: string;
    lastBackupAt: string | null;
    lastBackupStatus: string | null;
  };
}

export function DashboardPage() {
  const { user, hasPermission } = useAuth();
  const summaryQuery = useQuery({
    queryKey: ["dashboard", "summary"],
    queryFn: () => apiFetch<DashboardSummary>("/api/dashboard/summary"),
  });

  const d = summaryQuery.data;

  const kpis = [
    { label: "Today's Reports", value: d ? String(d.todaysReports) : "—" },
    { label: "This Month's Reports", value: d ? String(d.thisMonthReports) : "—" },
    { label: "Total Reports", value: d ? String(d.totalReports) : "—" },
    { label: "Pending Reports", value: d ? String(d.pendingReports) : "—" },
    { label: "Completed / Delivered", value: d ? String(d.deliveredReports) : "—" },
    { label: "Attachments Pending", value: d ? String(d.attachmentsPending) : "—" },
    { label: "Bridge Connection", value: d?.bridgeStatus ?? "OFFLINE" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-ink">Operational Dashboard</h1>
          <p className="text-xs text-muted">
            Non-financial clinical &amp; device operations overview for {user?.fullName}
          </p>
        </div>
        <Badge tone={d?.systemHealth.api === "ok" ? "success" : "warning"}>
          API &amp; PostgreSQL: {d?.systemHealth.db ?? "Checking"}
        </Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <Card key={kpi.label}>
            <div className="text-xs font-medium text-muted">{kpi.label}</div>
            <div className="mt-1 text-2xl font-bold text-ink">{kpi.value}</div>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Quick Actions">
          <div className="flex flex-wrap gap-2">
            {hasPermission(PERMISSIONS.CASE_CREATE) && (
              <Link to="/patients/new">
                <Button variant="primary">Add New Patient</Button>
              </Link>
            )}
            {hasPermission(PERMISSIONS.CASE_VIEW) && (
              <Link to="/reports">
                <Button variant="secondary">Open Reports</Button>
              </Link>
            )}
            {hasPermission(PERMISSIONS.ATTACHMENT_VIEW) && (
              <>
                <Link to="/attachments/photos">
                  <Button variant="secondary">Photo Management</Button>
                </Link>
                <Link to="/attachments/fingerprints">
                  <Button variant="secondary">Fingerprints</Button>
                </Link>
                <Link to="/attachments/xrays">
                  <Button variant="secondary">X-Rays</Button>
                </Link>
              </>
            )}
            {(hasPermission(PERMISSIONS.SAUDI_FINAL_CAPTURE) ||
              hasPermission(PERMISSIONS.SAUDI_FINAL_MANAGE)) && (
              <Link to="/saudi-final">
                <Button variant="secondary">Capture Saudi Final Photo</Button>
              </Link>
            )}
          </div>
        </Card>

        <Card title="System Health">
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted">Application API</span>
              <Badge tone={d?.systemHealth.api === "ok" ? "success" : "warning"}>
                {d?.systemHealth.api ?? "..."}
              </Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Windows Bridge</span>
              <Badge tone={d?.bridgeStatus === "ONLINE" ? "success" : "neutral"}>
                {d?.bridgeStatus ?? "OFFLINE"} ({d?.bridgePendingUploads ?? 0} queued)
              </Badge>
            </div>
            {(hasPermission(PERMISSIONS.AUDIT_VIEW_OPS) ||
              hasPermission(PERMISSIONS.SYSTEM_HEALTH_CONFIGURE)) && (
              <div className="flex justify-between">
                <span className="text-muted">Last Backup</span>
                <Badge tone="neutral">
                  {d?.systemHealth.lastBackupAt
                    ? new Date(d.systemHealth.lastBackupAt).toLocaleString()
                    : "Local Dev Mode"}
                </Badge>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
