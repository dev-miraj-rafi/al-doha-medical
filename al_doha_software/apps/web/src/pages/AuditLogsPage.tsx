import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { apiFetch } from "../lib/api";
import { Badge, Card, Input } from "../components/ui/Primitives";

interface AuditItem {
  id: string;
  actorUsername: string | null;
  actorRole: string;
  eventType: string;
  entityType: string;
  entityId: string;
  ipAddress: string | null;
  createdAt: string;
}

function auditTone(eventType: string): "danger" | "warning" | "success" | "info" | "neutral" {
  if (
    eventType.includes("DELETE") ||
    eventType.includes("REVOKE") ||
    eventType.includes("FAILED") ||
    eventType.includes("LOCK") ||
    eventType.includes("DISABLED")
  ) {
    return "danger";
  }
  if (eventType.includes("PASSWORD") || eventType.includes("RESET") || eventType.includes("UPDATE")) {
    return "warning";
  }
  if (eventType.includes("CREATE") || eventType.includes("LOGIN_SUCCESS") || eventType.includes("BACKUP")) {
    return "success";
  }
  return "info";
}

export function AuditLogsPage() {
  const [eventFilter, setEventFilter] = useState("");
  const query = useQuery({
    queryKey: ["audit-logs", eventFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (eventFilter.trim()) params.set("eventType", eventFilter.trim());
      return apiFetch<{ items: AuditItem[] }>(`/api/audit-logs?${params.toString()}`);
    },
  });

  const items = query.data?.items ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-headline text-[24px] leading-8 tracking-tight text-slate-100">
            Audit Logs (Read-Only)
          </h1>
          <p className="mt-1 text-[13px] text-slate-400">
            Immutable append-only security and business event ledger across all modules.
          </p>
        </div>
        <div className="w-full sm:w-72">
          <Input
            placeholder="Filter exact eventType..."
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value)}
          />
        </div>
      </div>

      <Card
        title="Event Ledger"
        actions={
          <Badge tone="info">
            <ShieldCheck className="h-3 w-3" /> {items.length} Events
          </Badge>
        }
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-subtle bg-surface-alt font-semibold uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {items.map((row) => (
                <tr key={row.id} className="hover:bg-surface-alt/50">
                  <td className="px-4 py-3 font-mono text-muted tabular-nums">
                    {new Date(row.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 font-medium text-ink">
                    {row.actorUsername ?? "System"}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone="neutral">{row.actorRole}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={auditTone(row.eventType)}>{row.eventType}</Badge>
                  </td>
                  <td className="px-4 py-3 font-mono text-muted">
                    {row.entityType}:{row.entityId.slice(0, 14)}
                  </td>
                  <td className="px-4 py-3 font-mono text-muted">{row.ipAddress ?? "-"}</td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-muted">
                    No matching audit events found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
