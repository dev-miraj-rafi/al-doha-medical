import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-lg font-bold text-ink">Audit Logs (Read-Only)</h1>
        <div className="w-64">
          <Input
            placeholder="Filter exact eventType..."
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value)}
          />
        </div>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-subtle text-xs text-muted">
              <tr>
                <th className="py-2 pr-4">Time</th>
                <th className="py-2 pr-4">Actor</th>
                <th className="py-2 pr-4">Role</th>
                <th className="py-2 pr-4">Event</th>
                <th className="py-2 pr-4">Entity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {(query.data?.items ?? []).map((row) => (
                <tr key={row.id}>
                  <td className="py-2 pr-4 text-xs text-muted">
                    {new Date(row.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2 pr-4">{row.actorUsername ?? "System"}</td>
                  <td className="py-2 pr-4">
                    <Badge tone="neutral">{row.actorRole}</Badge>
                  </td>
                  <td className="py-2 pr-4 font-mono text-xs">{row.eventType}</td>
                  <td className="py-2 pr-4 text-xs text-muted">
                    {row.entityType}:{row.entityId}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
