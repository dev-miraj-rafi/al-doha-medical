import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PERMISSIONS } from "@aldoha/shared";
import {
  Banknote,
  Calculator,
  History,
  LayoutDashboard,
  Pencil,
  PlusCircle,
  Receipt,
  Trash2,
  Wallet,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  Modal,
  Select,
} from "../components/ui/Primitives";

type AccountsTab = "OVERVIEW" | "ADD" | "COLLECTION" | "EXPENSE";

interface TypeBreakdown {
  medicalTypeId: string;
  medicalTypeName: string;
  passengers: number;
  amount: number;
}

interface PeriodSummary {
  totalCollection: number;
  totalExpense: number;
  totalBilling: number;
  totalPassengers: number;
  passengersByType: TypeBreakdown[];
}

interface ReferenceDueRow {
  referenceId: string;
  name: string;
  officeName: string | null;
  phone: string | null;
  isActive: boolean;
  openingBalance: number;
  totalBill: number;
  totalPaid: number;
  due: number;
}

interface OverviewResponse {
  selectedDate: string;
  todayDhaka: string;
  totalCashInHand: number;
  totalReferenceDue: number;
  daily: PeriodSummary;
  monthly: PeriodSummary;
  yearly: PeriodSummary;
  references: ReferenceDueRow[];
}

interface OptionsResponse {
  todayDhaka: string;
  references: Array<{ id: string; name: string; currentDue: number }>;
  medicalTypes: Array<{ id: string; name: string; currentPrice: number | null }>;
}

interface AccountEntryItem {
  id: string;
  businessDate: string;
  referenceId: string;
  referenceName: string;
  medicalTypeId: string;
  medicalTypeName: string;
  passengerCount: number;
  unitPrice: number;
  totalAmount: number;
}

interface CashCollectionItem {
  id: string;
  paymentDate: string;
  referenceId: string;
  referenceName: string;
  amount: number;
  note: string | null;
}

interface ExpenseItem {
  id: string;
  expenseDate: string;
  description: string;
  amount: number;
  sourceType: "MANUAL" | "HR_ADVANCE" | "HR_SALARY" | string;
  sourceRefId: string | null;
}

interface RefHistoryResponse {
  reference: { id: string; name: string; phone: string | null };
  summary: { openingBalance: number; totalBill: number; totalPaid: number; due: number };
  entries: AccountEntryItem[];
  collections: CashCollectionItem[];
}

function fmtMoney(n: number): string {
  return `৳ ${Number(n || 0).toLocaleString("en-BD", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function AccountsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PERMISSIONS.ACCOUNTS_MANAGE);

  const [tab, setTab] = useState<AccountsTab>("OVERVIEW");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  // Add Accounts form
  const [entryDate, setEntryDate] = useState("");
  const [entryRefId, setEntryRefId] = useState("");
  const [entryTypeId, setEntryTypeId] = useState("");
  const [entryCount, setEntryCount] = useState("1");
  const [entrySaving, setEntrySaving] = useState(false);

  // Cash Collection form
  const [colDate, setColDate] = useState("");
  const [colRefId, setColRefId] = useState("");
  const [colAmount, setColAmount] = useState("");
  const [colSaving, setColSaving] = useState(false);

  // Expense form
  const [expDate, setExpDate] = useState("");
  const [expDesc, setExpDesc] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expSaving, setExpSaving] = useState(false);

  // Edit / History Modals
  const [historyRefId, setHistoryRefId] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<AccountEntryItem | null>(null);
  const [editingCol, setEditingCol] = useState<CashCollectionItem | null>(null);
  const [editingExp, setEditingExp] = useState<ExpenseItem | null>(null);

  const optionsQ = useQuery({
    queryKey: ["accounts", "options"],
    queryFn: () => apiFetch<OptionsResponse>("/api/accounts/options"),
  });

  const overviewQ = useQuery({
    queryKey: ["accounts", "overview", selectedDate],
    queryFn: () => {
      const qs = selectedDate ? `?date=${encodeURIComponent(selectedDate)}` : "";
      return apiFetch<OverviewResponse>(`/api/accounts/overview${qs}`);
    },
  });

  const entriesQ = useQuery({
    queryKey: ["accounts", "entries"],
    enabled: tab === "ADD",
    queryFn: () => apiFetch<{ entries: AccountEntryItem[] }>("/api/accounts/entries"),
  });

  const collectionsQ = useQuery({
    queryKey: ["accounts", "collections"],
    enabled: tab === "COLLECTION",
    queryFn: () => apiFetch<{ collections: CashCollectionItem[] }>("/api/accounts/collections"),
  });

  const expensesQ = useQuery({
    queryKey: ["accounts", "expenses"],
    enabled: tab === "EXPENSE",
    queryFn: () => apiFetch<{ expenses: ExpenseItem[] }>("/api/accounts/expenses"),
  });

  const historyQ = useQuery({
    queryKey: ["accounts", "ref-history", historyRefId],
    enabled: Boolean(historyRefId),
    queryFn: () =>
      apiFetch<RefHistoryResponse>(`/api/accounts/references/${historyRefId}/history`),
  });

  // Sync default Asia/Dhaka date once loaded
  useEffect(() => {
    const today = optionsQ.data?.todayDhaka ?? overviewQ.data?.todayDhaka;
    if (!today) return;
    if (!selectedDate) setSelectedDate(today);
    if (!entryDate) setEntryDate(today);
    if (!colDate) setColDate(today);
    if (!expDate) setExpDate(today);
  }, [optionsQ.data?.todayDhaka, overviewQ.data?.todayDhaka, selectedDate, entryDate, colDate, expDate]);

  async function refreshAll() {
    await qc.invalidateQueries({ queryKey: ["accounts"] });
  }

  const selectedMedType = useMemo(
    () => (optionsQ.data?.medicalTypes ?? []).find((m) => m.id === entryTypeId),
    [optionsQ.data?.medicalTypes, entryTypeId]
  );
  const previewEntryTotal = useMemo(() => {
    const count = Number(entryCount);
    if (!selectedMedType?.currentPrice || !Number.isFinite(count) || count <= 0) return null;
    return selectedMedType.currentPrice * count;
  }, [selectedMedType, entryCount]);

  function flash(tone: "success" | "danger", text: string) {
    setNotice({ tone, text });
  }

  // ---- Create Handlers ----
  async function handleAddEntry(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    const count = Number(entryCount);
    if (!entryRefId || !entryTypeId) {
      flash("danger", "Select Reference and Medical Type.");
      return;
    }
    if (!Number.isInteger(count) || count <= 0) {
      flash("danger", "Total Passengers must be a positive whole number.");
      return;
    }
    setEntrySaving(true);
    try {
      await apiFetch("/api/accounts/entries", {
        method: "POST",
        body: JSON.stringify({
          businessDate: entryDate || undefined,
          referenceId: entryRefId,
          medicalTypeId: entryTypeId,
          passengerCount: count,
        }),
      });
      setEntryCount("1");
      await refreshAll();
      flash("success", "Saved! Totals updated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Could not save entry");
    } finally {
      setEntrySaving(false);
    }
  }

  async function handleAddCollection(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    const amt = Number(colAmount);
    if (!colRefId) {
      flash("danger", "Select a Reference.");
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      flash("danger", "Amount must be a positive number.");
      return;
    }
    setColSaving(true);
    try {
      await apiFetch("/api/accounts/collections", {
        method: "POST",
        body: JSON.stringify({
          paymentDate: colDate || undefined,
          referenceId: colRefId,
          amount: amt,
        }),
      });
      setColAmount("");
      await refreshAll();
      flash("success", "Cash collection saved! Cash & due updated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Could not save cash collection");
    } finally {
      setColSaving(false);
    }
  }

  async function handleAddExpense(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    const amt = Number(expAmount);
    if (!expDesc.trim()) {
      flash("danger", "Enter a description.");
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      flash("danger", "Amount must be a positive number.");
      return;
    }
    setExpSaving(true);
    try {
      await apiFetch("/api/accounts/expenses", {
        method: "POST",
        body: JSON.stringify({
          expenseDate: expDate || undefined,
          description: expDesc.trim(),
          amount: amt,
        }),
      });
      setExpDesc("");
      setExpAmount("");
      await refreshAll();
      flash("success", "Expense saved! Cash updated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Could not save expense");
    } finally {
      setExpSaving(false);
    }
  }

  // ---- Delete Handlers ----
  async function handleDeleteEntry(id: string) {
    if (!window.confirm("Delete this entry? Accounts will recalculate automatically.")) return;
    try {
      await apiFetch(`/api/accounts/entries/${id}`, { method: "DELETE" });
      await refreshAll();
      flash("success", "Entry deleted and totals recalculated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Delete failed");
    }
  }

  async function handleDeleteCol(id: string) {
    if (!window.confirm("Delete this cash collection? Cash & due will recalculate.")) return;
    try {
      await apiFetch(`/api/accounts/collections/${id}`, { method: "DELETE" });
      await refreshAll();
      flash("success", "Cash collection deleted and totals recalculated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Delete failed");
    }
  }

  async function handleDeleteExp(id: string) {
    if (!window.confirm("Delete this expense? Cash will recalculate automatically.")) return;
    try {
      await apiFetch(`/api/accounts/expenses/${id}`, { method: "DELETE" });
      await refreshAll();
      flash("success", "Expense deleted and totals recalculated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Delete failed");
    }
  }

  // ---- Update Handlers ----
  async function handleSaveEntryEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingEntry) return;
    const count = Number(editingEntry.passengerCount);
    if (!Number.isInteger(count) || count <= 0) {
      flash("danger", "Passenger count must be a positive whole number.");
      return;
    }
    try {
      await apiFetch(`/api/accounts/entries/${editingEntry.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          businessDate: editingEntry.businessDate,
          referenceId: editingEntry.referenceId,
          medicalTypeId: editingEntry.medicalTypeId,
          passengerCount: count,
        }),
      });
      setEditingEntry(null);
      await refreshAll();
      flash("success", "Entry updated and totals recalculated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Update failed");
    }
  }

  async function handleSaveColEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingCol) return;
    const amt = Number(editingCol.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      flash("danger", "Amount must be a positive number.");
      return;
    }
    try {
      await apiFetch(`/api/accounts/collections/${editingCol.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          paymentDate: editingCol.paymentDate,
          referenceId: editingCol.referenceId,
          amount: amt,
        }),
      });
      setEditingCol(null);
      await refreshAll();
      flash("success", "Cash collection updated and totals recalculated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Update failed");
    }
  }

  async function handleSaveExpEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingExp) return;
    const amt = Number(editingExp.amount);
    if (!editingExp.description.trim() || !Number.isFinite(amt) || amt <= 0) {
      flash("danger", "Enter a description and positive amount.");
      return;
    }
    try {
      await apiFetch(`/api/accounts/expenses/${editingExp.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          expenseDate: editingExp.expenseDate,
          description: editingExp.description.trim(),
          amount: amt,
        }),
      });
      setEditingExp(null);
      await refreshAll();
      flash("success", "Expense updated and cash recalculated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Update failed");
    }
  }

  const ov = overviewQ.data;
  const refs = optionsQ.data?.references ?? [];
  const medTypes = optionsQ.data?.medicalTypes ?? [];

  const tabs: Array<{ id: AccountsTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: "OVERVIEW", label: "Overview", icon: LayoutDashboard },
    { id: "ADD", label: "Add Accounts", icon: PlusCircle },
    { id: "COLLECTION", label: "Cash Collection", icon: Banknote },
    { id: "EXPENSE", label: "Expenses", icon: Receipt },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-ink">Accounts</h1>
        <div className="text-xs font-medium text-muted">
          Dhaka Date: <strong className="text-ink">{ov?.todayDhaka ?? "..."}</strong>
        </div>
      </div>

      {/* 4 Sub-Menu Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-subtle pb-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setNotice(null);
              }}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                active
                  ? "bg-accent text-accent-fg shadow-sm"
                  : "border border-subtle bg-surface text-ink hover:border-accent/50 hover:bg-surface-alt"
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {/* ===================== 1. OVERVIEW ===================== */}
      {tab === "OVERVIEW" && (
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-semibold text-ink">
                Showing figures for Date / Month / Year:
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="rounded-lg border border-subtle bg-surface px-3 py-1.5 text-sm text-ink outline-none focus:border-accent"
                />
                {ov && selectedDate !== ov.todayDhaka && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setSelectedDate(ov.todayDhaka)}
                  >
                    Today
                  </Button>
                )}
              </div>
            </div>
          </Card>

          {/* Highlight Totals: Daily Expected Collection, Cash in Hand & Total Reference Due */}
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="border-sky-200 bg-sky-50/70">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-sky-700">
                    Daily Expected Collection
                  </div>
                  <div className="mt-1 text-3xl font-bold text-sky-950">
                    {fmtMoney(ov?.daily.totalBilling ?? 0)}
                  </div>
                  <div className="mt-1 text-xs text-sky-800">
                    From {ov?.daily.totalPassengers ?? 0} passenger(s) on {ov?.selectedDate ?? "..."}
                  </div>
                </div>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white">
                  <Calculator className="h-6 w-6" />
                </div>
              </div>
            </Card>

            <Card className="border-emerald-200 bg-emerald-50/70">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                    Total Cash in Hand
                  </div>
                  <div className="mt-1 text-3xl font-bold text-emerald-900">
                    {fmtMoney(ov?.totalCashInHand ?? 0)}
                  </div>
                  <div className="mt-1 text-xs text-emerald-700">
                    All Cash Received minus All Expenses (Cash Only)
                  </div>
                </div>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <Wallet className="h-6 w-6" />
                </div>
              </div>
            </Card>

            <Card className="border-amber-200 bg-amber-50/70">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                    Total Reference Due
                  </div>
                  <div className="mt-1 text-3xl font-bold text-amber-950">
                    {fmtMoney(ov?.totalReferenceDue ?? 0)}
                  </div>
                  <div className="mt-1 text-xs text-amber-800">
                    Total pending balance from all References
                  </div>
                </div>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
                  <Banknote className="h-6 w-6" />
                </div>
              </div>
            </Card>
          </div>

          {/* Daily / Monthly / Yearly Cards */}
          <div className="grid gap-4 lg:grid-cols-3">
            {[
              { title: `Daily (${ov?.selectedDate ?? "..."})`, data: ov?.daily },
              {
                title: `This Month (${(ov?.selectedDate ?? "").slice(0, 7) || "..."})`,
                data: ov?.monthly,
              },
              {
                title: `This Year (${(ov?.selectedDate ?? "").slice(0, 4) || "..."})`,
                data: ov?.yearly,
              },
            ].map((period) => (
              <Card key={period.title} className="space-y-3">
                <div className="text-sm font-bold text-ink">{period.title}</div>
                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-lg border border-sky-200/70 bg-sky-50/60 p-2">
                    <div className="text-[11px] font-medium text-sky-800">Expected Collection</div>
                    <div className="mt-0.5 text-sm font-bold text-accent">
                      {fmtMoney(period.data?.totalBilling ?? 0)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-surface-alt p-2">
                    <div className="text-[11px] font-medium text-muted">Cash Collected</div>
                    <div className="mt-0.5 text-sm font-bold text-emerald-700">
                      {fmtMoney(period.data?.totalCollection ?? 0)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-surface-alt p-2">
                    <div className="text-[11px] font-medium text-muted">Expense</div>
                    <div className="mt-0.5 text-sm font-bold text-rose-700">
                      {fmtMoney(period.data?.totalExpense ?? 0)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-surface-alt p-2">
                    <div className="text-[11px] font-medium text-muted">Passengers</div>
                    <div className="mt-0.5 text-sm font-bold text-ink">
                      {period.data?.totalPassengers ?? 0}
                    </div>
                  </div>
                </div>
                <div className="space-y-1 border-t border-subtle pt-2 text-xs">
                  {(period.data?.passengersByType ?? []).length === 0 ? (
                    <div className="text-muted">No passenger entries.</div>
                  ) : (
                    (period.data?.passengersByType ?? []).map((t) => (
                      <div key={t.medicalTypeId} className="flex items-center justify-between gap-2">
                        <span className="text-muted">{t.medicalTypeName}</span>
                        <span className="font-semibold text-ink">
                          {t.passengers} pax · {fmtMoney(t.amount)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </Card>
            ))}
          </div>

          {/* Reference Due List */}
          <Card className="overflow-hidden p-0">
            <div className="border-b border-subtle bg-surface-alt px-4 py-3 text-sm font-bold text-ink">
              Reference Due List
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-subtle text-xs font-semibold uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3 text-right">Total Bill</th>
                    <th className="px-4 py-3 text-right">Total Paid</th>
                    <th className="px-4 py-3 text-right">Due</th>
                    <th className="px-4 py-3 text-right">History</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {(ov?.references ?? []).length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-muted">
                        No references added yet (add in Admin Control).
                      </td>
                    </tr>
                  )}
                  {(ov?.references ?? []).map((r) => (
                    <tr key={r.referenceId} className="hover:bg-surface-alt/50">
                      <td className="px-4 py-3 font-medium text-ink">{r.name}</td>
                      <td className="px-4 py-3 text-right text-muted">{fmtMoney(r.totalBill)}</td>
                      <td className="px-4 py-3 text-right text-emerald-700">
                        {fmtMoney(r.totalPaid)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Badge tone={r.due > 0 ? "warning" : "success"}>
                          {fmtMoney(r.due)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setHistoryRefId(r.referenceId)}
                        >
                          <History className="h-3.5 w-3.5" />
                          History
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ===================== 2. ADD ACCOUNTS ===================== */}
      {tab === "ADD" && (
        <div className="space-y-4">
          {canManage && (
            <Card>
              <form onSubmit={handleAddEntry} className="grid gap-3 md:grid-cols-5 md:items-end">
                <Input
                  label="Date"
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  required
                />
                <Select
                  label="Reference"
                  value={entryRefId}
                  onChange={(e) => setEntryRefId(e.target.value)}
                  required
                >
                  <option value="">-- Select --</option>
                  {refs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </Select>
                <Select
                  label="Medical Type"
                  value={entryTypeId}
                  onChange={(e) => setEntryTypeId(e.target.value)}
                  required
                >
                  <option value="">-- Select --</option>
                  {medTypes.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.currentPrice !== null ? fmtMoney(m.currentPrice) : "No price"})
                    </option>
                  ))}
                </Select>
                <Input
                  label="Total Passengers"
                  type="number"
                  min="1"
                  step="1"
                  value={entryCount}
                  onChange={(e) => setEntryCount(e.target.value)}
                  required
                />
                <Button type="submit" disabled={entrySaving}>
                  {entrySaving
                    ? "Saving..."
                    : previewEntryTotal !== null
                      ? `Save (${fmtMoney(previewEntryTotal)})`
                      : "Save"}
                </Button>
              </form>
            </Card>
          )}

          <Card className="overflow-hidden p-0">
            <div className="border-b border-subtle bg-surface-alt px-4 py-3 text-sm font-bold text-ink">
              Account Entries History
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-subtle text-xs font-semibold uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3">Medical Type</th>
                    <th className="px-4 py-3 text-right">Passengers</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    {canManage && <th className="px-4 py-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {(entriesQ.data?.entries ?? []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-muted">
                        No entries yet.
                      </td>
                    </tr>
                  )}
                  {(entriesQ.data?.entries ?? []).map((row) => (
                    <tr key={row.id} className="hover:bg-surface-alt/50">
                      <td className="whitespace-nowrap px-4 py-3 text-muted">
                        {row.businessDate}
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">{row.referenceName}</td>
                      <td className="px-4 py-3 text-ink">{row.medicalTypeName}</td>
                      <td className="px-4 py-3 text-right font-semibold">{row.passengerCount}</td>
                      <td className="px-4 py-3 text-right font-semibold text-accent">
                        {fmtMoney(row.totalAmount)}
                      </td>
                      {canManage && (
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setEditingEntry({ ...row })}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => void handleDeleteEntry(row.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ===================== 3. CASH COLLECTION ===================== */}
      {tab === "COLLECTION" && (
        <div className="space-y-4">
          {canManage && (
            <Card>
              <form
                onSubmit={handleAddCollection}
                className="grid gap-3 md:grid-cols-4 md:items-end"
              >
                <Input
                  label="Date"
                  type="date"
                  value={colDate}
                  onChange={(e) => setColDate(e.target.value)}
                  required
                />
                <Select
                  label="Reference"
                  value={colRefId}
                  onChange={(e) => setColRefId(e.target.value)}
                  required
                >
                  <option value="">-- Select --</option>
                  {refs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} (Due: {fmtMoney(r.currentDue)})
                    </option>
                  ))}
                </Select>
                <Input
                  label="Cash Amount"
                  type="number"
                  min="1"
                  step="any"
                  placeholder="e.g. 5000"
                  value={colAmount}
                  onChange={(e) => setColAmount(e.target.value)}
                  required
                />
                <Button type="submit" disabled={colSaving}>
                  {colSaving ? "Saving..." : "Save Cash"}
                </Button>
              </form>
            </Card>
          )}

          <Card className="overflow-hidden p-0">
            <div className="border-b border-subtle bg-surface-alt px-4 py-3 text-sm font-bold text-ink">
              Cash Collection History
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-subtle text-xs font-semibold uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    {canManage && <th className="px-4 py-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {(collectionsQ.data?.collections ?? []).length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-muted">
                        No cash collections yet.
                      </td>
                    </tr>
                  )}
                  {(collectionsQ.data?.collections ?? []).map((row) => (
                    <tr key={row.id} className="hover:bg-surface-alt/50">
                      <td className="whitespace-nowrap px-4 py-3 text-muted">
                        {row.paymentDate}
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">{row.referenceName}</td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                        {fmtMoney(row.amount)}
                      </td>
                      {canManage && (
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setEditingCol({ ...row })}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => void handleDeleteCol(row.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ===================== 4. EXPENSES ===================== */}
      {tab === "EXPENSE" && (
        <div className="space-y-4">
          {canManage && (
            <Card>
              <form
                onSubmit={handleAddExpense}
                className="grid gap-3 md:grid-cols-4 md:items-end"
              >
                <Input
                  label="Date"
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  required
                />
                <Input
                  label="Description"
                  placeholder="e.g. Tea, Electricity bill"
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  required
                />
                <Input
                  label="Amount"
                  type="number"
                  min="1"
                  step="any"
                  placeholder="e.g. 500"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  required
                />
                <Button type="submit" disabled={expSaving}>
                  {expSaving ? "Saving..." : "Save Expense"}
                </Button>
              </form>
            </Card>
          )}

          <Card className="overflow-hidden p-0">
            <div className="border-b border-subtle bg-surface-alt px-4 py-3 text-sm font-bold text-ink">
              Expense History
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-subtle text-xs font-semibold uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    {canManage && <th className="px-4 py-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {(expensesQ.data?.expenses ?? []).length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-muted">
                        No expenses yet.
                      </td>
                    </tr>
                  )}
                  {(expensesQ.data?.expenses ?? []).map((row) => {
                    const isHr = row.sourceType !== "MANUAL";
                    return (
                      <tr key={row.id} className="hover:bg-surface-alt/50">
                        <td className="whitespace-nowrap px-4 py-3 text-muted">
                          {row.expenseDate}
                        </td>
                        <td className="px-4 py-3 font-medium text-ink">
                          {row.description}{" "}
                          {isHr && (
                            <span className="ml-1.5">
                              <Badge tone="neutral">
                                {row.sourceType === "HR_ADVANCE" ? "HR Advance" : "HR Salary"}
                              </Badge>
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-rose-700">
                          {fmtMoney(row.amount)}
                        </td>
                        {canManage && (
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <div className="inline-flex gap-1.5">
                              <Button
                                size="sm"
                                variant="secondary"
                                title={isHr ? "Edit on HR page" : "Edit expense"}
                                onClick={() =>
                                  isHr ? navigate("/hr") : setEditingExp({ ...row })
                                }
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => void handleDeleteExp(row.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ===================== Reference History Modal ===================== */}
      <Modal
        open={Boolean(historyRefId)}
        title={`History: ${historyQ.data?.reference.name ?? "..."}`}
        onClose={() => setHistoryRefId(null)}
      >
        {historyQ.data && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-surface-alt p-2">
                <div className="text-muted">Total Bill</div>
                <div className="font-bold text-ink">{fmtMoney(historyQ.data.summary.totalBill)}</div>
              </div>
              <div className="rounded-lg bg-surface-alt p-2">
                <div className="text-muted">Total Paid</div>
                <div className="font-bold text-emerald-700">
                  {fmtMoney(historyQ.data.summary.totalPaid)}
                </div>
              </div>
              <div className="rounded-lg bg-surface-alt p-2">
                <div className="text-muted">Due</div>
                <div className="font-bold text-amber-800">{fmtMoney(historyQ.data.summary.due)}</div>
              </div>
            </div>

            <div>
              <div className="mb-1 text-xs font-bold uppercase text-muted">Cash Collections</div>
              {historyQ.data.collections.length === 0 ? (
                <div className="text-xs text-muted">No collections recorded.</div>
              ) : (
                <div className="max-h-40 divide-y divide-subtle overflow-y-auto rounded-lg border border-subtle text-xs">
                  {historyQ.data.collections.map((c) => (
                    <div key={c.id} className="flex items-center justify-between px-3 py-2">
                      <span>{c.paymentDate}</span>
                      <span className="font-semibold text-emerald-700">{fmtMoney(c.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="mb-1 text-xs font-bold uppercase text-muted">Account Entries</div>
              {historyQ.data.entries.length === 0 ? (
                <div className="text-xs text-muted">No entries recorded.</div>
              ) : (
                <div className="max-h-40 divide-y divide-subtle overflow-y-auto rounded-lg border border-subtle text-xs">
                  {historyQ.data.entries.map((en) => (
                    <div key={en.id} className="flex items-center justify-between px-3 py-2">
                      <span>
                        {en.businessDate} &middot; {en.medicalTypeName} ({en.passengerCount} pax)
                      </span>
                      <span className="font-semibold text-accent">{fmtMoney(en.totalAmount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* ===================== Edit Entry Modal ===================== */}
      <Modal
        open={Boolean(editingEntry)}
        title="Edit Account Entry"
        onClose={() => setEditingEntry(null)}
      >
        {editingEntry && (
          <form onSubmit={handleSaveEntryEdit} className="space-y-3">
            <Input
              label="Date"
              type="date"
              value={editingEntry.businessDate}
              onChange={(e) => setEditingEntry({ ...editingEntry, businessDate: e.target.value })}
              required
            />
            <Select
              label="Reference"
              value={editingEntry.referenceId}
              onChange={(e) => setEditingEntry({ ...editingEntry, referenceId: e.target.value })}
              required
            >
              {refs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
            <Select
              label="Medical Type"
              value={editingEntry.medicalTypeId}
              onChange={(e) => setEditingEntry({ ...editingEntry, medicalTypeId: e.target.value })}
              required
            >
              {medTypes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
            <Input
              label="Total Passengers"
              type="number"
              min="1"
              step="1"
              value={String(editingEntry.passengerCount)}
              onChange={(e) =>
                setEditingEntry({ ...editingEntry, passengerCount: Number(e.target.value) })
              }
              required
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditingEntry(null)}>
                Cancel
              </Button>
              <Button type="submit">Save Changes</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ===================== Edit Cash Collection Modal ===================== */}
      <Modal
        open={Boolean(editingCol)}
        title="Edit Cash Collection"
        onClose={() => setEditingCol(null)}
      >
        {editingCol && (
          <form onSubmit={handleSaveColEdit} className="space-y-3">
            <Input
              label="Date"
              type="date"
              value={editingCol.paymentDate}
              onChange={(e) => setEditingCol({ ...editingCol, paymentDate: e.target.value })}
              required
            />
            <Select
              label="Reference"
              value={editingCol.referenceId}
              onChange={(e) => setEditingCol({ ...editingCol, referenceId: e.target.value })}
              required
            >
              {refs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
            <Input
              label="Cash Amount"
              type="number"
              min="1"
              step="any"
              value={String(editingCol.amount)}
              onChange={(e) => setEditingCol({ ...editingCol, amount: Number(e.target.value) })}
              required
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditingCol(null)}>
                Cancel
              </Button>
              <Button type="submit">Save Changes</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ===================== Edit Expense Modal ===================== */}
      <Modal
        open={Boolean(editingExp)}
        title="Edit Expense"
        onClose={() => setEditingExp(null)}
      >
        {editingExp && (
          <form onSubmit={handleSaveExpEdit} className="space-y-3">
            <Input
              label="Date"
              type="date"
              value={editingExp.expenseDate}
              onChange={(e) => setEditingExp({ ...editingExp, expenseDate: e.target.value })}
              required
            />
            <Input
              label="Description"
              value={editingExp.description}
              onChange={(e) => setEditingExp({ ...editingExp, description: e.target.value })}
              required
            />
            <Input
              label="Amount"
              type="number"
              min="1"
              step="any"
              value={String(editingExp.amount)}
              onChange={(e) => setEditingExp({ ...editingExp, amount: Number(e.target.value) })}
              required
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditingExp(null)}>
                Cancel
              </Button>
              <Button type="submit">Save Changes</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
