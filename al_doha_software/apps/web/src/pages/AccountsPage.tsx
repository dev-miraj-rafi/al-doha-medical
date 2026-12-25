import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PERMISSIONS } from "@aldoha/shared";
import {
  Banknote,
  Calculator,
  CalendarDays,
  History,
  LayoutDashboard,
  Pencil,
  PlusCircle,
  Receipt,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { isoToShortDotDate } from "../lib/dateFormat";
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  Modal,
  Select,
} from "../components/ui/Primitives";

type AccountsTab = "OVERVIEW" | "ADD" | "COLLECTION" | "EXPENSE" | "HISTORY";
type HistoryMode = "year" | "month" | "date";

const EXPENSE_PRESETS = [
  "Snacks / Tea & Coffee",
  "Paper",
  "Office Equipment",
  "Report Delivery Cost",
  "Water Bill",
  "Internet Bill",
  "Office Rent",
  "Reagents Bill",
] as const;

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
  todayPassengers?: number;
  todayBilling?: number;
  todayCollection?: number;
}

interface OverviewResponse {
  selectedDate: string;
  todayDhaka: string;
  totalCashInHand: number;
  totalReferenceDue: number;
  allTimeTotalPassengers?: number;
  daily: PeriodSummary;
  references: ReferenceDueRow[];
}

interface HistoryResponse {
  mode: HistoryMode;
  selectedValue: string;
  label: string;
  startDate: string;
  endDate: string;
  todayDhaka: string;
  overall: {
    totalPassengers: number;
    totalDue: number;
    totalCashInHand: number;
  };
  period: PeriodSummary & {
    profit: number;
    expectedProfit: number;
  };
  references: Array<{
    referenceId: string;
    name: string;
    passengers: number;
    billing: number;
    collection: number;
    currentDue: number;
  }>;
  entries: Array<{
    id: string;
    businessDate: string;
    referenceName: string;
    medicalTypeName: string;
    passengerCount: number;
    totalAmount: number;
  }>;
  collections: Array<{
    id: string;
    paymentDate: string;
    referenceName: string;
    amount: number;
  }>;
  expenses: Array<{
    id: string;
    expenseDate: string;
    description: string;
    amount: number;
    sourceType: string;
  }>;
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

interface DeleteConfirmTarget {
  kind: "ENTRY" | "COLLECTION" | "EXPENSE";
  id: string;
  date: string;
  title: string;
  subtitle: string;
  amount: number;
  isHrLinked?: boolean;
}

function fmtMoney(n: number): string {
  return `৳ ${Number(n || 0).toLocaleString("en-BD", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function sanitizeWholePositive(raw: string): string {
  return raw.replace(/\D/g, "");
}

function sanitizeDecimalPositive(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const firstDot = cleaned.indexOf(".");
  if (firstDot === -1) return cleaned;
  return cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, "");
}

export function AccountsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PERMISSIONS.ACCOUNTS_MANAGE);

  const [tab, setTab] = useState<AccountsTab>("OVERVIEW");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  // Add Accounts form (keyboard-only positive integer)
  const [entryDate, setEntryDate] = useState("");
  const [entryRefId, setEntryRefId] = useState("");
  const [entryTypeId, setEntryTypeId] = useState("");
  const [entryCount, setEntryCount] = useState("1");
  const [entrySaving, setEntrySaving] = useState(false);

  // Cash Collection form (keyboard-only positive number)
  const [colDate, setColDate] = useState("");
  const [colRefId, setColRefId] = useState("");
  const [colAmount, setColAmount] = useState("");
  const [colSaving, setColSaving] = useState(false);

  // Expense form with common presets + Other manual write
  const [expDate, setExpDate] = useState("");
  const [expPreset, setExpPreset] = useState<string>(EXPENSE_PRESETS[0]);
  const [expCustomDesc, setExpCustomDesc] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expSaving, setExpSaving] = useState(false);

  // History Tab state
  const [historyMode, setHistoryMode] = useState<HistoryMode>("month");
  const [historyYear, setHistoryYear] = useState<string>("");
  const [historyMonth, setHistoryMonth] = useState<string>("");
  const [historyDate, setHistoryDate] = useState<string>("");

  // Modals
  const [historyRefId, setHistoryRefId] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<{
    item: AccountEntryItem;
    countText: string;
  } | null>(null);
  const [editingCol, setEditingCol] = useState<{
    item: CashCollectionItem;
    amountText: string;
  } | null>(null);
  const [editingExp, setEditingExp] = useState<{
    item: ExpenseItem;
    amountText: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteConfirmTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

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

  const historyTabQ = useQuery({
    queryKey: ["accounts", "history", historyMode, historyYear, historyMonth, historyDate],
    enabled: tab === "HISTORY",
    queryFn: () => {
      const p = new URLSearchParams({ mode: historyMode });
      if (historyMode === "year" && historyYear) p.set("year", historyYear);
      if (historyMode === "month" && historyMonth) p.set("month", historyMonth);
      if (historyMode === "date" && historyDate) p.set("date", historyDate);
      return apiFetch<HistoryResponse>(`/api/accounts/history?${p.toString()}`);
    },
  });

  const refHistoryQ = useQuery({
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
    if (!historyYear) setHistoryYear(today.slice(0, 4));
    if (!historyMonth) setHistoryMonth(today.slice(0, 7));
    if (!historyDate) setHistoryDate(today);
  }, [
    optionsQ.data?.todayDhaka,
    overviewQ.data?.todayDhaka,
    selectedDate,
    entryDate,
    colDate,
    expDate,
    historyYear,
    historyMonth,
    historyDate,
  ]);

  async function refreshAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["accounts"] }),
      qc.invalidateQueries({ queryKey: ["hr"] }),
    ]);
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
    const finalDesc = expPreset === "OTHER" ? expCustomDesc.trim() : expPreset;
    const amt = Number(expAmount);
    if (!finalDesc) {
      flash("danger", "Enter an expense description.");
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
          description: finalDesc,
          amount: amt,
        }),
      });
      setExpCustomDesc("");
      setExpAmount("");
      await refreshAll();
      flash("success", "Expense saved! Cash updated.");
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Could not save expense");
    } finally {
      setExpSaving(false);
    }
  }

  // ---- Permanent Delete Handler (with Modal Confirmation) ----
  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setNotice(null);
    try {
      if (deleteTarget.kind === "ENTRY") {
        await apiFetch(`/api/accounts/entries/${deleteTarget.id}`, { method: "DELETE" });
      } else if (deleteTarget.kind === "COLLECTION") {
        await apiFetch(`/api/accounts/collections/${deleteTarget.id}`, { method: "DELETE" });
      } else {
        await apiFetch(`/api/accounts/expenses/${deleteTarget.id}`, { method: "DELETE" });
      }
      const wasHr = deleteTarget.isHrLinked;
      setDeleteTarget(null);
      await refreshAll();
      flash(
        "success",
        wasHr
          ? "Transaction deleted. Accounts recalculated and HR employee record updated."
          : "Transaction deleted and all Accounts totals recalculated."
      );
    } catch (err) {
      flash("danger", err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  }

  // ---- Edit Save Handlers ----
  async function handleSaveEntryEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingEntry) return;
    const count = Number(editingEntry.countText);
    if (!Number.isInteger(count) || count <= 0) {
      flash("danger", "Total Passengers must be a positive whole number.");
      return;
    }
    try {
      await apiFetch(`/api/accounts/entries/${editingEntry.item.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          businessDate: editingEntry.item.businessDate,
          referenceId: editingEntry.item.referenceId,
          medicalTypeId: editingEntry.item.medicalTypeId,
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
    const amt = Number(editingCol.amountText);
    if (!Number.isFinite(amt) || amt <= 0) {
      flash("danger", "Amount must be a positive number.");
      return;
    }
    try {
      await apiFetch(`/api/accounts/collections/${editingCol.item.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          paymentDate: editingCol.item.paymentDate,
          referenceId: editingCol.item.referenceId,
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
    const amt = Number(editingExp.amountText);
    if (!editingExp.item.description.trim() || !Number.isFinite(amt) || amt <= 0) {
      flash("danger", "Enter a description and positive amount.");
      return;
    }
    try {
      await apiFetch(`/api/accounts/expenses/${editingExp.item.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          expenseDate: editingExp.item.expenseDate,
          description: editingExp.item.description.trim(),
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
  const hist = historyTabQ.data;
  const refs = optionsQ.data?.references ?? [];
  const medTypes = optionsQ.data?.medicalTypes ?? [];

  const tabs: Array<{ id: AccountsTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: "OVERVIEW", label: "Overview", icon: LayoutDashboard },
    { id: "ADD", label: "Add Accounts", icon: PlusCircle },
    { id: "COLLECTION", label: "Cash Collection", icon: Banknote },
    { id: "EXPENSE", label: "Expenses", icon: Receipt },
    { id: "HISTORY", label: "History", icon: CalendarDays },
  ];

  const currentYearNum = Number((ov?.todayDhaka ?? "2026").slice(0, 4));
  const yearOptions = Array.from({ length: 6 }, (_, i) => String(currentYearNum - i));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">Accounts</h1>
        <div className="rounded-lg border border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-muted">
          Dhaka Date:{" "}
          <strong className="font-mono text-ink">
            {ov?.todayDhaka ? isoToShortDotDate(ov.todayDhaka) : "..."}
          </strong>
        </div>
      </div>

      {/* Bigger, Clearer Mobile-Responsive Sub-Menu Tabs */}
      <div className="flex flex-wrap gap-2.5 border-b border-subtle pb-3">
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
              className={`inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 py-3 text-[15px] font-bold transition sm:flex-none ${
                active
                  ? "bg-accent text-accent-fg shadow-md"
                  : "border border-subtle bg-surface text-ink hover:border-accent/50 hover:bg-surface-alt"
              }`}
            >
              <Icon className="h-4.5 w-4.5 shrink-0" />
              {t.label}
            </button>
          );
        })}
      </div>

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {/* ===================== 1. OVERVIEW (Today Only — Colorful & Visual) ===================== */}
      {tab === "OVERVIEW" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-subtle bg-surface px-4 py-3 shadow-sm">
            <span className="text-sm font-bold text-ink">Showing Daily Overview For:</span>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="h-10 rounded-lg border border-subtle bg-surface px-3 text-sm font-medium text-ink outline-none focus:border-accent"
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

          {/* 3 Big Colorful Top Cards */}
          <div className="grid gap-4 lg:grid-cols-3">
            {/* 1. Daily Passenger Collection (with per-type counts) */}
            <div className="rounded-2xl border-2 border-blue-200 bg-gradient-to-br from-blue-50 via-sky-50 to-indigo-100/70 p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-extrabold uppercase tracking-wider text-blue-700">
                    Daily Passenger Collection
                  </div>
                  <div className="mt-1.5 text-3xl font-extrabold text-blue-950">
                    {fmtMoney(ov?.daily.totalBilling ?? 0)}
                  </div>
                  <div className="mt-1 text-sm font-semibold text-blue-800">
                    Total Passengers: {ov?.daily.totalPassengers ?? 0}
                  </div>
                </div>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
                  <Calculator className="h-6 w-6" />
                </div>
              </div>
              <div className="mt-4 space-y-1.5 border-t border-blue-200/80 pt-3 text-xs">
                {(ov?.daily.passengersByType ?? []).length === 0 ? (
                  <div className="font-medium text-blue-800/70">No passenger entries today.</div>
                ) : (
                  (ov?.daily.passengersByType ?? []).map((t) => (
                    <div
                      key={t.medicalTypeId}
                      className="flex items-center justify-between gap-2 rounded-lg bg-white/70 px-2.5 py-1.5"
                    >
                      <span className="font-semibold text-blue-950">{t.medicalTypeName}</span>
                      <span className="font-bold text-blue-800">
                        {t.passengers} pax &middot; {fmtMoney(t.amount)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* 2. Today Cash Collection */}
            <div className="flex flex-col justify-between rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50 via-green-50 to-teal-100/70 p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                    Today Cash Collection
                  </div>
                  <div className="mt-1.5 text-3xl font-extrabold text-emerald-950">
                    {fmtMoney(ov?.daily.totalCollection ?? 0)}
                  </div>
                </div>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
                  <Wallet className="h-6 w-6" />
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between rounded-lg bg-white/75 px-3 py-2 text-sm">
                <span className="font-semibold text-emerald-800">Total Cash Now</span>
                <strong className="font-extrabold text-emerald-950">
                  {fmtMoney(ov?.totalCashInHand ?? 0)}
                </strong>
              </div>
            </div>

            {/* 3. Today Expense */}
            <div className="flex flex-col justify-between rounded-2xl border-2 border-rose-200 bg-gradient-to-br from-rose-50 via-red-50 to-orange-100/60 p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-extrabold uppercase tracking-wider text-rose-700">
                    Today Expense
                  </div>
                  <div className="mt-1.5 text-3xl font-extrabold text-rose-950">
                    {fmtMoney(ov?.daily.totalExpense ?? 0)}
                  </div>
                </div>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-sm">
                  <Receipt className="h-6 w-6" />
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between rounded-lg bg-white/75 px-3 py-2 text-sm">
                <span className="font-semibold text-rose-800">Total Ref Due</span>
                <strong className="font-extrabold text-red-700">
                  {fmtMoney(ov?.totalReferenceDue ?? 0)}
                </strong>
              </div>
            </div>
          </div>

          {/* Reference Cards Grid */}
          <div className="space-y-3">
            <h2 className="text-lg font-extrabold text-ink">References</h2>
            {(ov?.references ?? []).length === 0 ? (
              <Card className="py-8 text-center text-sm text-muted">
                No references added yet (add in Admin Control).
              </Card>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {(ov?.references ?? []).map((r) => (
                  <div
                    key={r.referenceId}
                    className="flex flex-col justify-between rounded-2xl border border-subtle bg-surface p-4 shadow-sm transition hover:border-blue-300 hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-base font-extrabold text-ink">{r.name}</div>
                        {r.phone && <div className="text-xs text-muted">{r.phone}</div>}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setHistoryRefId(r.referenceId)}
                        className="shrink-0 rounded-lg px-3 py-1.5 font-semibold"
                      >
                        <History className="h-3.5 w-3.5" />
                        History
                      </Button>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2 text-center">
                      <div className="rounded-xl bg-blue-50/80 p-2.5">
                        <div className="text-[11px] font-bold uppercase text-blue-700">
                          Today Pax
                        </div>
                        <div className="mt-0.5 text-lg font-extrabold text-blue-950">
                          {r.todayPassengers ?? 0}
                        </div>
                      </div>
                      <div className="rounded-xl bg-emerald-50/80 p-2.5">
                        <div className="text-[11px] font-bold uppercase text-emerald-700">
                          Today Cash
                        </div>
                        <div className="mt-0.5 text-base font-extrabold text-emerald-900">
                          {fmtMoney(r.todayCollection ?? 0)}
                        </div>
                      </div>
                    </div>

                    <div
                      className={`mt-3 flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                        r.due > 0
                          ? "border-red-300 bg-red-50 text-red-700"
                          : "border-emerald-200 bg-emerald-50 text-emerald-800"
                      }`}
                    >
                      <span className="text-xs font-extrabold uppercase tracking-wide">
                        Total Due
                      </span>
                      <strong className="text-lg font-extrabold">{fmtMoney(r.due)}</strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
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
                  type="text"
                  inputMode="numeric"
                  value={entryCount}
                  onChange={(e) => setEntryCount(sanitizeWholePositive(e.target.value))}
                  onWheel={(e) => e.currentTarget.blur()}
                  placeholder="e.g. 5"
                  className="font-mono font-semibold"
                  required
                />
                <Button
                  type="submit"
                  disabled={entrySaving}
                  className="h-[42px] rounded-xl text-sm font-bold"
                >
                  {entrySaving
                    ? "Saving..."
                    : previewEntryTotal !== null
                      ? `Save (${fmtMoney(previewEntryTotal)})`
                      : "Save"}
                </Button>
              </form>
            </Card>
          )}

          <Card className="hidden overflow-hidden p-0 md:block">
            <div className="border-b border-subtle bg-blue-50/80 px-4 py-3 text-sm font-bold text-[#0f3460]">
              Account Entries
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-subtle text-xs font-bold uppercase tracking-wide text-muted">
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
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-muted">
                        {isoToShortDotDate(row.businessDate)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-ink">{row.referenceName}</td>
                      <td className="px-4 py-3 text-ink">{row.medicalTypeName}</td>
                      <td className="px-4 py-3 text-right font-bold">{row.passengerCount}</td>
                      <td className="px-4 py-3 text-right font-bold text-accent">
                        {fmtMoney(row.totalAmount)}
                      </td>
                      {canManage && (
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setEditingEntry({
                                  item: { ...row },
                                  countText: String(row.passengerCount),
                                })
                              }
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: "ENTRY",
                                  id: row.id,
                                  date: row.businessDate,
                                  title: `${row.referenceName} — ${row.medicalTypeName}`,
                                  subtitle: `${row.passengerCount} passenger(s)`,
                                  amount: row.totalAmount,
                                })
                              }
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

          <div className="space-y-3 md:hidden">
            {(entriesQ.data?.entries ?? []).map((row) => (
              <Card key={row.id} className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-ink">{row.referenceName}</div>
                    <div className="text-xs text-muted">
                      {row.medicalTypeName} &middot; {row.passengerCount} pax
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-extrabold text-accent">{fmtMoney(row.totalAmount)}</div>
                    <div className="font-mono text-xs text-muted">
                      {isoToShortDotDate(row.businessDate)}
                    </div>
                  </div>
                </div>
                {canManage && (
                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setEditingEntry({
                          item: { ...row },
                          countText: String(row.passengerCount),
                        })
                      }
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        setDeleteTarget({
                          kind: "ENTRY",
                          id: row.id,
                          date: row.businessDate,
                          title: `${row.referenceName} — ${row.medicalTypeName}`,
                          subtitle: `${row.passengerCount} passenger(s)`,
                          amount: row.totalAmount,
                        })
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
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
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 5000"
                  value={colAmount}
                  onChange={(e) => setColAmount(sanitizeDecimalPositive(e.target.value))}
                  onWheel={(e) => e.currentTarget.blur()}
                  className="font-mono font-semibold"
                  required
                />
                <Button
                  type="submit"
                  disabled={colSaving}
                  className="h-[42px] rounded-xl bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700"
                >
                  {colSaving ? "Saving..." : "Save Cash"}
                </Button>
              </form>
            </Card>
          )}

          <Card className="hidden overflow-hidden p-0 md:block">
            <div className="border-b border-subtle bg-emerald-50/80 px-4 py-3 text-sm font-bold text-emerald-900">
              Cash Collection History
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-subtle text-xs font-bold uppercase tracking-wide text-muted">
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
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-muted">
                        {isoToShortDotDate(row.paymentDate)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-ink">{row.referenceName}</td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-700">
                        {fmtMoney(row.amount)}
                      </td>
                      {canManage && (
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setEditingCol({
                                  item: { ...row },
                                  amountText: String(row.amount),
                                })
                              }
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: "COLLECTION",
                                  id: row.id,
                                  date: row.paymentDate,
                                  title: `Cash Collection — ${row.referenceName}`,
                                  subtitle: "Cash received from reference",
                                  amount: row.amount,
                                })
                              }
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

          <div className="space-y-3 md:hidden">
            {(collectionsQ.data?.collections ?? []).map((row) => (
              <Card key={row.id} className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold text-ink">{row.referenceName}</div>
                  <div className="text-right">
                    <div className="font-extrabold text-emerald-700">
                      {fmtMoney(row.amount)}
                    </div>
                    <div className="font-mono text-xs text-muted">
                      {isoToShortDotDate(row.paymentDate)}
                    </div>
                  </div>
                </div>
                {canManage && (
                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setEditingCol({
                          item: { ...row },
                          amountText: String(row.amount),
                        })
                      }
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        setDeleteTarget({
                          kind: "COLLECTION",
                          id: row.id,
                          date: row.paymentDate,
                          title: `Cash Collection — ${row.referenceName}`,
                          subtitle: "Cash received from reference",
                          amount: row.amount,
                        })
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* ===================== 4. EXPENSES (Presets + Other) ===================== */}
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
                <Select
                  label="Expense Type"
                  value={expPreset}
                  onChange={(e) => setExpPreset(e.target.value)}
                >
                  {EXPENSE_PRESETS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                  <option value="OTHER">Other (Write Manually)</option>
                </Select>
                <Input
                  label="Amount"
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 500"
                  value={expAmount}
                  onChange={(e) => setExpAmount(sanitizeDecimalPositive(e.target.value))}
                  onWheel={(e) => e.currentTarget.blur()}
                  className="font-mono font-semibold"
                  required
                />
                <Button
                  type="submit"
                  disabled={expSaving}
                  className="h-[42px] rounded-xl bg-rose-600 text-sm font-bold text-white hover:bg-rose-700"
                >
                  {expSaving ? "Saving..." : "Save Expense"}
                </Button>

                {expPreset === "OTHER" && (
                  <div className="md:col-span-4">
                    <Input
                      label="Custom Expense Description *"
                      placeholder="Write expense reason..."
                      value={expCustomDesc}
                      onChange={(e) => setExpCustomDesc(e.target.value)}
                      required
                    />
                  </div>
                )}
              </form>
            </Card>
          )}

          <Card className="hidden overflow-hidden p-0 md:block">
            <div className="border-b border-subtle bg-rose-50/80 px-4 py-3 text-sm font-bold text-rose-900">
              Expense History
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-subtle text-xs font-bold uppercase tracking-wide text-muted">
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
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-muted">
                          {isoToShortDotDate(row.expenseDate)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-ink">
                          {row.description}{" "}
                          {isHr && (
                            <span className="ml-1.5">
                              <Badge tone="neutral">
                                {row.sourceType === "HR_ADVANCE" ? "HR Advance" : "HR Salary"}
                              </Badge>
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-rose-700">
                          {fmtMoney(row.amount)}
                        </td>
                        {canManage && (
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <div className="inline-flex gap-2">
                              <Button
                                size="sm"
                                variant="secondary"
                                title={isHr ? "Edit on HR page" : "Edit expense"}
                                onClick={() =>
                                  isHr
                                    ? navigate("/hr")
                                    : setEditingExp({
                                        item: { ...row },
                                        amountText: String(row.amount),
                                      })
                                }
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() =>
                                  setDeleteTarget({
                                    kind: "EXPENSE",
                                    id: row.id,
                                    date: row.expenseDate,
                                    title: row.description,
                                    subtitle: isHr
                                      ? row.sourceType === "HR_ADVANCE"
                                        ? "HR Advance expense"
                                        : "HR Salary expense"
                                      : "Manual expense",
                                    amount: row.amount,
                                    isHrLinked: isHr,
                                  })
                                }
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

          <div className="space-y-3 md:hidden">
            {(expensesQ.data?.expenses ?? []).map((row) => {
              const isHr = row.sourceType !== "MANUAL";
              return (
                <Card key={row.id} className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-ink">{row.description}</div>
                      {isHr && (
                        <div className="mt-1">
                          <Badge tone="neutral">
                            {row.sourceType === "HR_ADVANCE" ? "HR Advance" : "HR Salary"}
                          </Badge>
                        </div>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="font-extrabold text-rose-700">{fmtMoney(row.amount)}</div>
                      <div className="font-mono text-xs text-muted">
                        {isoToShortDotDate(row.expenseDate)}
                      </div>
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex justify-end gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          isHr
                            ? navigate("/hr")
                            : setEditingExp({
                                item: { ...row },
                                amountText: String(row.amount),
                              })
                        }
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() =>
                          setDeleteTarget({
                            kind: "EXPENSE",
                            id: row.id,
                            date: row.expenseDate,
                            title: row.description,
                            subtitle: isHr ? "HR-linked expense" : "Manual expense",
                            amount: row.amount,
                            isHrLinked: isHr,
                          })
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </Button>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================== 5. HISTORY (Year / Month / Date + Profit) ===================== */}
      {tab === "HISTORY" && (
        <div className="space-y-5">
          {/* Live All-Time Summary Strip */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-blue-200 bg-blue-50/80 p-4">
              <div className="text-xs font-extrabold uppercase tracking-wide text-blue-700">
                Total Passengers
              </div>
              <div className="mt-1 text-3xl font-extrabold text-blue-950">
                {hist?.overall.totalPassengers ?? 0}
              </div>
            </div>
            <div className="rounded-2xl border border-red-200 bg-red-50/80 p-4">
              <div className="text-xs font-extrabold uppercase tracking-wide text-red-700">
                Total Due
              </div>
              <div className="mt-1 text-3xl font-extrabold text-red-800">
                {fmtMoney(hist?.overall.totalDue ?? 0)}
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4">
              <div className="text-xs font-extrabold uppercase tracking-wide text-emerald-700">
                Total Cash Now
              </div>
              <div className="mt-1 text-3xl font-extrabold text-emerald-900">
                {fmtMoney(hist?.overall.totalCashInHand ?? 0)}
              </div>
            </div>
          </div>

          {/* Mode Selector: Year / Month / Date */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {(["year", "month", "date"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setHistoryMode(m)}
                    className={`rounded-lg px-4 py-2 text-sm font-bold capitalize transition ${
                      historyMode === m
                        ? "bg-accent text-white shadow-sm"
                        : "border border-subtle bg-surface-alt text-ink hover:border-accent"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {historyMode === "year" && (
                  <select
                    value={historyYear}
                    onChange={(e) => setHistoryYear(e.target.value)}
                    className="h-10 rounded-lg border border-subtle bg-surface px-3 text-sm font-semibold text-ink outline-none focus:border-accent"
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                )}
                {historyMode === "month" && (
                  <input
                    type="month"
                    value={historyMonth}
                    onChange={(e) => setHistoryMonth(e.target.value)}
                    className="h-10 rounded-lg border border-subtle bg-surface px-3 text-sm font-semibold text-ink outline-none focus:border-accent"
                  />
                )}
                {historyMode === "date" && (
                  <input
                    type="date"
                    value={historyDate}
                    onChange={(e) => setHistoryDate(e.target.value)}
                    className="h-10 rounded-lg border border-subtle bg-surface px-3 text-sm font-semibold text-ink outline-none focus:border-accent"
                  />
                )}
              </div>
            </div>
          </Card>

          {hist && (
            <>
              {/* Period KPIs + Profit */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-xl border border-subtle bg-surface p-4">
                  <div className="text-[11px] font-bold uppercase text-muted">
                    Passengers ({hist.label})
                  </div>
                  <div className="mt-1 text-2xl font-extrabold text-ink">
                    {hist.period.totalPassengers}
                  </div>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
                  <div className="text-[11px] font-bold uppercase text-blue-700">Expected Bill</div>
                  <div className="mt-1 text-2xl font-extrabold text-blue-950">
                    {fmtMoney(hist.period.totalBilling)}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                  <div className="text-[11px] font-bold uppercase text-emerald-700">
                    Cash Collected
                  </div>
                  <div className="mt-1 text-2xl font-extrabold text-emerald-900">
                    {fmtMoney(hist.period.totalCollection)}
                  </div>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4">
                  <div className="text-[11px] font-bold uppercase text-rose-700">Expense</div>
                  <div className="mt-1 text-2xl font-extrabold text-rose-900">
                    {fmtMoney(hist.period.totalExpense)}
                  </div>
                </div>
                <div className="rounded-xl border-2 border-indigo-300 bg-gradient-to-br from-indigo-50 to-blue-100/70 p-4">
                  <div className="flex items-center gap-1 text-[11px] font-extrabold uppercase text-indigo-800">
                    <TrendingUp className="h-3.5 w-3.5" />
                    Profit (Cash)
                  </div>
                  <div
                    className={`mt-1 text-2xl font-extrabold ${
                      hist.period.profit >= 0 ? "text-indigo-950" : "text-red-700"
                    }`}
                  >
                    {fmtMoney(hist.period.profit)}
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-indigo-800">
                    Expected: {fmtMoney(hist.period.expectedProfit)}
                  </div>
                </div>
              </div>

              {/* Period Reference Summary */}
              <Card className="overflow-hidden p-0">
                <div className="border-b border-subtle bg-blue-50/80 px-4 py-3 text-sm font-bold text-[#0f3460]">
                  Reference Details ({hist.label})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="border-b border-subtle text-xs font-bold uppercase tracking-wide text-muted">
                      <tr>
                        <th className="px-4 py-3">Reference</th>
                        <th className="px-4 py-3 text-right">Pax</th>
                        <th className="px-4 py-3 text-right">Bill</th>
                        <th className="px-4 py-3 text-right">Collected</th>
                        <th className="px-4 py-3 text-right">Current Due</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-subtle">
                      {hist.references.map((r) => (
                        <tr key={r.referenceId} className="hover:bg-surface-alt/50">
                          <td className="px-4 py-3 font-semibold text-ink">{r.name}</td>
                          <td className="px-4 py-3 text-right font-bold">{r.passengers}</td>
                          <td className="px-4 py-3 text-right text-blue-800">
                            {fmtMoney(r.billing)}
                          </td>
                          <td className="px-4 py-3 text-right text-emerald-700">
                            {fmtMoney(r.collection)}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-extrabold ${
                              r.currentDue > 0 ? "text-red-700" : "text-emerald-700"
                            }`}
                          >
                            {fmtMoney(r.currentDue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Period Expenses List */}
              <Card className="overflow-hidden p-0">
                <div className="border-b border-subtle bg-rose-50/80 px-4 py-3 text-sm font-bold text-rose-900">
                  Expenses ({hist.label})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="border-b border-subtle text-xs font-bold uppercase tracking-wide text-muted">
                      <tr>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Description</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-subtle">
                      {hist.expenses.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="px-4 py-6 text-center text-muted">
                            No expenses recorded in this period.
                          </td>
                        </tr>
                      ) : (
                        hist.expenses.map((ex) => (
                          <tr key={ex.id}>
                            <td className="whitespace-nowrap px-4 py-3 font-mono text-muted">
                              {isoToShortDotDate(ex.expenseDate)}
                            </td>
                            <td className="px-4 py-3 font-medium text-ink">{ex.description}</td>
                            <td className="px-4 py-3 text-right font-bold text-rose-700">
                              {fmtMoney(ex.amount)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </div>
      )}

      {/* ===================== Permanent Delete Confirmation Modal ===================== */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Delete Transaction Permanently?"
        onClose={() => !deleting && setDeleteTarget(null)}
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-red-200 bg-red-50/70 p-4 text-sm">
              <div className="font-bold text-red-900">{deleteTarget.title}</div>
              <div className="mt-1 text-xs text-red-800">
                {isoToShortDotDate(deleteTarget.date)} &middot; {deleteTarget.subtitle}
              </div>
              <div className="mt-2 text-lg font-extrabold text-red-700">
                {fmtMoney(deleteTarget.amount)}
              </div>
            </div>
            <p className="text-xs text-muted">
              {deleteTarget.isHrLinked
                ? "Deleting this HR-linked expense will permanently remove it, recalculate all Accounts totals, and revert the linked salary/advance inside the HR module."
                : "This transaction will be permanently deleted and all Accounts totals (Cash, Due, Overview, and History) will recalculate immediately."}
            </p>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
              >
                <Trash2 className="h-4 w-4" />
                {deleting ? "Deleting..." : "Delete Permanently"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ===================== Reference History Modal ===================== */}
      <Modal
        open={Boolean(historyRefId)}
        title={`History: ${refHistoryQ.data?.reference.name ?? "..."}`}
        onClose={() => setHistoryRefId(null)}
      >
        {refHistoryQ.data && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-surface-alt p-2">
                <div className="text-muted">Total Bill</div>
                <div className="font-bold text-ink">
                  {fmtMoney(refHistoryQ.data.summary.totalBill)}
                </div>
              </div>
              <div className="rounded-lg bg-surface-alt p-2">
                <div className="text-muted">Total Paid</div>
                <div className="font-bold text-emerald-700">
                  {fmtMoney(refHistoryQ.data.summary.totalPaid)}
                </div>
              </div>
              <div className="rounded-lg bg-red-50 p-2">
                <div className="text-red-700">Due</div>
                <div className="font-extrabold text-red-700">
                  {fmtMoney(refHistoryQ.data.summary.due)}
                </div>
              </div>
            </div>

            <div>
              <div className="mb-1 text-xs font-bold uppercase text-muted">Cash Collections</div>
              {refHistoryQ.data.collections.length === 0 ? (
                <div className="text-xs text-muted">No collections recorded.</div>
              ) : (
                <div className="max-h-40 divide-y divide-subtle overflow-y-auto rounded-lg border border-subtle text-xs">
                  {refHistoryQ.data.collections.map((c) => (
                    <div key={c.id} className="flex items-center justify-between px-3 py-2">
                      <span className="font-mono">{isoToShortDotDate(c.paymentDate)}</span>
                      <span className="font-semibold text-emerald-700">{fmtMoney(c.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="mb-1 text-xs font-bold uppercase text-muted">Account Entries</div>
              {refHistoryQ.data.entries.length === 0 ? (
                <div className="text-xs text-muted">No entries recorded.</div>
              ) : (
                <div className="max-h-40 divide-y divide-subtle overflow-y-auto rounded-lg border border-subtle text-xs">
                  {refHistoryQ.data.entries.map((en) => (
                    <div key={en.id} className="flex items-center justify-between px-3 py-2">
                      <span>
                        {isoToShortDotDate(en.businessDate)} &middot; {en.medicalTypeName} (
                        {en.passengerCount} pax)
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
              value={editingEntry.item.businessDate}
              onChange={(e) =>
                setEditingEntry({
                  ...editingEntry,
                  item: { ...editingEntry.item, businessDate: e.target.value },
                })
              }
              required
            />
            <Select
              label="Reference"
              value={editingEntry.item.referenceId}
              onChange={(e) =>
                setEditingEntry({
                  ...editingEntry,
                  item: { ...editingEntry.item, referenceId: e.target.value },
                })
              }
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
              value={editingEntry.item.medicalTypeId}
              onChange={(e) =>
                setEditingEntry({
                  ...editingEntry,
                  item: { ...editingEntry.item, medicalTypeId: e.target.value },
                })
              }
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
              type="text"
              inputMode="numeric"
              value={editingEntry.countText}
              onChange={(e) =>
                setEditingEntry({
                  ...editingEntry,
                  countText: sanitizeWholePositive(e.target.value),
                })
              }
              onWheel={(e) => e.currentTarget.blur()}
              className="font-mono font-semibold"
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
              value={editingCol.item.paymentDate}
              onChange={(e) =>
                setEditingCol({
                  ...editingCol,
                  item: { ...editingCol.item, paymentDate: e.target.value },
                })
              }
              required
            />
            <Select
              label="Reference"
              value={editingCol.item.referenceId}
              onChange={(e) =>
                setEditingCol({
                  ...editingCol,
                  item: { ...editingCol.item, referenceId: e.target.value },
                })
              }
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
              type="text"
              inputMode="decimal"
              value={editingCol.amountText}
              onChange={(e) =>
                setEditingCol({
                  ...editingCol,
                  amountText: sanitizeDecimalPositive(e.target.value),
                })
              }
              onWheel={(e) => e.currentTarget.blur()}
              className="font-mono font-semibold"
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
              value={editingExp.item.expenseDate}
              onChange={(e) =>
                setEditingExp({
                  ...editingExp,
                  item: { ...editingExp.item, expenseDate: e.target.value },
                })
              }
              required
            />
            <Input
              label="Description"
              value={editingExp.item.description}
              onChange={(e) =>
                setEditingExp({
                  ...editingExp,
                  item: { ...editingExp.item, description: e.target.value },
                })
              }
              required
            />
            <Input
              label="Amount"
              type="text"
              inputMode="decimal"
              value={editingExp.amountText}
              onChange={(e) =>
                setEditingExp({
                  ...editingExp,
                  amountText: sanitizeDecimalPositive(e.target.value),
                })
              }
              onWheel={(e) => e.currentTarget.blur()}
              className="font-mono font-semibold"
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
