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
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-headline text-[24px] leading-8 tracking-tight text-ink">
            Audit Logs (Read-Only)
          </h1>
          <p className="mt-0.5 text-[13px] text-muted">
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

      <Card noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-subtle bg-surface-alt text-xs font-semibold text-muted">
              <tr>
                <th className="px-4 py-2.5">Time</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Event</th>
                <th className="px-4 py-2.5">Entity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {(query.data?.items ?? []).map((row) => (
                <tr key={row.id} className="hover:bg-surface-alt/50">
                  <td className="px-4 py-2.5 font-mono text-xs text-muted tabular-nums">
                    {new Date(row.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-ink">
                    {row.actorUsername ?? "System"}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge tone="neutral">{row.actorRole}</Badge>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs font-semibold text-accent">
                    {row.eventType}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-muted">
                    {row.entityType}:{row.entityId}
                  </td>
                </tr>
              ))}
              {(query.data?.items ?? []).length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-xs text-muted">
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
