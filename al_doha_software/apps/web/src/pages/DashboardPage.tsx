import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { PERMISSIONS } from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Badge, Button, Card } from "../components/ui/Primitives";

export function DashboardPage() {
  const { user, hasPermission } = useAuth();
  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: () => apiFetch<{ status: string; db: string }>("/api/health"),
  });

  const kpis = [
    { label: "Today's Reports", value: "0", note: "Enabled in Step 2" },
    { label: "This Month's Reports", value: "0", note: "Enabled in Step 2" },
    { label: "Total Reports", value: "0", note: "Enabled in Step 2" },
    { label: "Pending Reports", value: "0", note: "Enabled in Step 2" },
    { label: "Completed / Delivered", value: "0", note: "Enabled in Step 2" },
    { label: "Attachments Pending", value: "0", note: "Enabled in Step 2" },
    { label: "Windows Bridge Status", value: "Offline", note: "Enabled in Step 3" },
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
        <Badge tone={healthQuery.data?.status === "ok" ? "success" : "warning"}>
          API &amp; PostgreSQL: {healthQuery.data?.status === "ok" ? "Connected" : "Checking"}
        </Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <Card key={kpi.label}>
            <div className="text-xs font-medium text-muted">{kpi.label}</div>
            <div className="mt-1 text-2xl font-bold text-ink">{kpi.value}</div>
            <div className="mt-1 text-[11px] text-muted">{kpi.note}</div>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Quick Actions">
          <div className="flex flex-wrap gap-2">
            {hasPermission(PERMISSIONS.MASTER_VIEW) && (
              <Link to="/master-data">
                <Button variant="secondary">Open Master Data</Button>
              </Link>
            )}
            {hasPermission(PERMISSIONS.USER_MANAGE) && (
              <Link to="/users">
                <Button variant="secondary">Manage Users</Button>
              </Link>
            )}
            {(hasPermission(PERMISSIONS.AUDIT_VIEW_ALL) ||
              hasPermission(PERMISSIONS.AUDIT_VIEW_OPS)) && (
              <Link to="/audit-logs">
                <Button variant="secondary">View Audit Logs</Button>
              </Link>
            )}
            <Link to="/profile">
              <Button variant="primary">Profile &amp; Theme</Button>
            </Link>
          </div>
        </Card>

        <Card title="System Health">
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted">Application API</span>
              <Badge tone={healthQuery.data?.status === "ok" ? "success" : "danger"}>
                {healthQuery.data?.status ?? "..."}
              </Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Windows Bridge</span>
              <Badge tone="neutral">Pending Step 3</Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Last Backup</span>
              <Badge tone="neutral">Local Dev Mode</Badge>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
