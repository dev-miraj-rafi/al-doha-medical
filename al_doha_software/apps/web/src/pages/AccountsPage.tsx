import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PERMISSIONS } from "@aldoha/shared";
import {
  Banknote,
  Calculator,
  CalendarDays,
  ChevronRight,
  History,
  LayoutDashboard,
  Pencil,
  PlusCircle,
  Receipt,
  Search,
  Trash2,
  TrendingUp,
  Users,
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
type RefFilter = "ALL" | "HAS_DUE" | "CLEARED";
type HistoryRefFilter = "ALL" | "ACTIVE" | "HAS_DUE";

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

function fmtCount(n: number): string {
  return Number(n || 0).toLocaleString("en-US");
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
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
  const [refFilter, setRefFilter] = useState<RefFilter>("ALL");
  const [dailyDetailsOpen, setDailyDetailsOpen] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  // History Reference Checkout filters
  const [histRefFilter, setHistRefFilter] = useState<HistoryRefFilter>("ALL");
  const [histRefSearch, setHistRefSearch] = useState("");

  // Add Accounts form (keyboard-only positive integer — starts blank)
  const [entryDate, setEntryDate] = useState("");
  const [entryRefId, setEntryRefId] = useState("");
  const [entryTypeId, setEntryTypeId] = useState("");
  const [entryCount, setEntryCount] = useState("");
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
  const [historyRefModal, setHistoryRefModal] = useState<{
    referenceId: string;
    scope: "ALL_TIME" | "PERIOD";
    modeLabel?: string;
    periodDisplay?: string;
    startDate?: string;
    endDate?: string;
    periodStats?: {
      passengers: number;
      billing: number;
      collection: number;
    };
  } | null>(null);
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
    queryKey: ["accounts", "ref-history", historyRefModal?.referenceId ?? null],
    enabled: Boolean(historyRefModal?.referenceId),
    queryFn: () =>
      apiFetch<RefHistoryResponse>(
        `/api/accounts/references/${historyRefModal!.referenceId}/history`
      ),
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
      setEntryCount("");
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

  const allOverviewRefs = ov?.references ?? [];
  const dueCount = useMemo(
    () => allOverviewRefs.filter((r) => r.due > 0).length,
    [allOverviewRefs]
  );
  const clearedCount = allOverviewRefs.length - dueCount;
  const filteredOverviewRefs = useMemo(() => {
    if (refFilter === "HAS_DUE") return allOverviewRefs.filter((r) => r.due > 0);
    if (refFilter === "CLEARED") return allOverviewRefs.filter((r) => r.due <= 0);
    return allOverviewRefs;
  }, [allOverviewRefs, refFilter]);

  const allHistoryRefs = hist?.references ?? [];
  const activeHistoryRefCount = useMemo(
    () =>
      allHistoryRefs.filter((r) => r.passengers > 0 || r.billing > 0 || r.collection > 0).length,
    [allHistoryRefs]
  );
  const dueHistoryRefCount = useMemo(
    () => allHistoryRefs.filter((r) => r.currentDue > 0).length,
    [allHistoryRefs]
  );

  const filteredHistoryRefs = useMemo(() => {
    const q = histRefSearch.trim().toLowerCase();
    return allHistoryRefs.filter((r) => {
      if (
        histRefFilter === "ACTIVE" &&
        r.passengers === 0 &&
        r.billing === 0 &&
        r.collection === 0
      ) {
        return false;
      }
      if (histRefFilter === "HAS_DUE" && r.currentDue <= 0) {
        return false;
      }
      if (q && !r.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [allHistoryRefs, histRefFilter, histRefSearch]);

  const historyModeLabel =
    historyMode === "year" ? "Year" : historyMode === "month" ? "Month" : "Date";
  const historyPeriodDisplay =
    historyMode === "date" && hist?.selectedValue
      ? isoToShortDotDate(hist.selectedValue)
      : (hist?.label ?? "");

  const tabs: Array<{ id: AccountsTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: "OVERVIEW", label: "Overview", icon: LayoutDashboard },
    { id: "ADD", label: "Add Accounts", icon: PlusCircle },
    { id: "COLLECTION", label: "Cash Collection", icon: Banknote },
    { id: "EXPENSE", label: "Expenses", icon: Receipt },
    { id: "HISTORY", label: "History", icon: CalendarDays },
  ];

  const currentYearNum = Number((ov?.todayDhaka ?? "2026").slice(0, 4));
  const yearOptions = Array.from({ length: 6 }, (_, i) => String(currentYearNum - i));

  // Breakdown bar scale for History tab
  const breakdownBase = Math.max(
    hist?.period.totalBilling ?? 0,
    hist?.period.totalCollection ?? 0,
    hist?.period.totalExpense ?? 0,
    1
  );

  return (
    <div className="space-y-5">
      {/* Compact Header Row: Accounts Title + Dhaka Date */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-headline text-[24px] leading-8 text-ink">Accounts</h1>
        <Badge tone="neutral">
          Dhaka Date: {ov?.todayDhaka ? isoToShortDotDate(ov.todayDhaka) : "..."}
        </Badge>
      </div>

      {/* Same-Row Feature Tabs + Bigger Highlighted Total Cash Now Box on the Right */}
      <div className="flex flex-col gap-3 border-b border-subtle pb-3.5 xl:flex-row xl:items-center xl:justify-between">
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          {tabs.map((t, idx) => {
            const Icon = t.icon;
            const active = tab === t.id;
            const spanLastOnMobile = idx === tabs.length - 1 ? "col-span-2 sm:col-span-1" : "";
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setNotice(null);
                }}
                className={`inline-flex h-[40px] items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-all duration-150 active:scale-[0.98] ${spanLastOnMobile} ${
                  active
                    ? "bg-accent text-accent-fg shadow-[0_2px_8px_rgba(0,71,171,0.24)]"
                    : "border border-subtle bg-surface text-ink hover:bg-surface-alt"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-4 rounded-xl border-2 border-[#6EE7B7] bg-[#ECFDF5] px-5 py-2.5 shadow-[0_4px_14px_-4px_rgba(5,122,85,0.22)]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#057A55] text-white shadow-sm">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-xs font-extrabold uppercase tracking-[0.06em] text-[#065F46]">
              Total Cash Now
            </span>
          </div>
          <strong className="whitespace-nowrap font-sans text-[22px] font-extrabold leading-none tracking-[-0.02em] text-[#065F46] tabular-nums sm:text-[24px]">
            {fmtMoney(ov?.totalCashInHand ?? 0)}
          </strong>
        </div>
      </div>

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {/* ===================== 1. OVERVIEW (Clean Hero Cards + Easy-Check Reference Cards) ===================== */}
      {tab === "OVERVIEW" && (
        <div className="space-y-6">
          {/* Date Selector Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-subtle bg-surface px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <span className="text-sm font-semibold text-ink">Showing Daily Overview For</span>
            <div className="flex items-center gap-2">
              <input
                type="date"
                aria-label="Overview Date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="h-[38px] rounded-lg border border-subtle bg-surface px-3 text-sm text-ink tabular-nums outline-none transition-colors duration-150 focus:border-accent focus:ring-2 focus:ring-accent/20"
              />
              {ov && selectedDate !== ov.todayDhaka && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setSelectedDate(ov.todayDhaka)}
                >
                  Today
                </Button>
              )}
            </div>
          </div>

          {/* Top 3 Equal-Height Full-Box Gradient Hero Cards (Clean — No Total Cash / Ref Due Footer Strips) */}
          <section aria-label="Daily Financial Summary" className="grid gap-4 lg:grid-cols-3">
            {/* 1. Today Bill — Medical Blue Gradient */}
            <div className="relative flex min-h-[148px] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#003580] via-[#0047AB] to-[#1D6CE0] p-5 text-white shadow-[0_12px_28px_-10px_rgba(0,71,171,0.5)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/10"
              />
              <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold uppercase tracking-[0.06em] text-blue-100/90">
                    Today Bill
                  </div>
                  <div className="mt-2 font-headline text-[30px] leading-9 text-white tabular-nums">
                    {fmtMoney(ov?.daily.totalBilling ?? 0)}
                  </div>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 backdrop-blur-sm">
                  <Calculator className="h-5 w-5 text-white" aria-hidden="true" />
                </div>
              </div>

              <div className="relative mt-4 flex items-center justify-between gap-2 pt-1">
                <div className="text-xs font-medium text-blue-50 tabular-nums">
                  Today Passengers:{" "}
                  <strong className="ml-1 text-sm font-bold text-white">
                    {fmtCount(ov?.daily.totalPassengers ?? 0)}
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={() => setDailyDetailsOpen(true)}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 text-xs font-bold text-[#0047AB] shadow-sm transition-colors duration-150 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                >
                  <span>Details</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* 2. Today Cash Collection — Clinical Emerald Gradient */}
            <div className="relative flex min-h-[148px] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#045E41] via-[#057A55] to-[#0E9F6E] p-5 text-white shadow-[0_12px_28px_-10px_rgba(5,122,85,0.48)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/10"
              />
              <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold uppercase tracking-[0.06em] text-emerald-100/90">
                    Today Cash Collection
                  </div>
                  <div className="mt-2 font-headline text-[30px] leading-9 text-white tabular-nums">
                    {fmtMoney(ov?.daily.totalCollection ?? 0)}
                  </div>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 backdrop-blur-sm">
                  <Wallet className="h-5 w-5 text-white" aria-hidden="true" />
                </div>
              </div>

              <div className="relative mt-4 text-xs font-medium text-emerald-100/85 tabular-nums">
                Cash received · {selectedDate ? isoToShortDotDate(selectedDate) : "..."}
              </div>
            </div>

            {/* 3. Today Expense — Clinical Crimson Gradient */}
            <div className="relative flex min-h-[148px] flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#991B1B] via-[#B91C1C] to-[#DC2626] p-5 text-white shadow-[0_12px_28px_-10px_rgba(185,28,28,0.48)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/10"
              />
              <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold uppercase tracking-[0.06em] text-red-100/90">
                    Today Expense
                  </div>
                  <div className="mt-2 font-headline text-[30px] leading-9 text-white tabular-nums">
                    {fmtMoney(ov?.daily.totalExpense ?? 0)}
                  </div>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 backdrop-blur-sm">
                  <Receipt className="h-5 w-5 text-white" aria-hidden="true" />
                </div>
              </div>

              <div className="relative mt-4 text-xs font-medium text-red-100/85 tabular-nums">
                Expenses recorded · {selectedDate ? isoToShortDotDate(selectedDate) : "..."}
              </div>
            </div>
          </section>

          {/* Clearly Separated References Section — Simplified 4-Metric Easy-Check Cards */}
          <section
            aria-label="References Directory"
            className="space-y-4 border-t border-subtle pt-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-headline text-[18px] leading-6 text-ink">References</h2>
                <Badge tone="neutral">{allOverviewRefs.length}</Badge>
                <Badge tone="info" dot={false}>
                  {selectedDate
                    ? selectedDate === ov?.todayDhaka
                      ? `Today · ${isoToShortDotDate(selectedDate)}`
                      : `Date · ${isoToShortDotDate(selectedDate)}`
                    : "..."}
                </Badge>
              </div>

              <div role="group" aria-label="Filter references" className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "ALL", label: "All", count: allOverviewRefs.length },
                    { id: "HAS_DUE", label: "Has Due", count: dueCount },
                    { id: "CLEARED", label: "Cleared", count: clearedCount },
                  ] as const
                ).map((pill) => {
                  const active = refFilter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setRefFilter(pill.id)}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors duration-150 ${
                        active
                          ? "border-accent bg-accent text-white shadow-sm"
                          : "border-subtle bg-surface text-muted hover:bg-surface-alt hover:text-ink"
                      }`}
                    >
                      <span>{pill.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 font-mono text-[10.5px] leading-none tabular-nums ${
                          active ? "bg-white/20 text-white" : "bg-surface-alt text-muted"
                        }`}
                      >
                        {pill.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {allOverviewRefs.length === 0 ? (
              <Card className="text-center text-sm text-muted">
                No references added yet (add in Admin Control).
              </Card>
            ) : filteredOverviewRefs.length === 0 ? (
              <Card className="text-center text-sm text-muted">
                No references match this filter.
              </Card>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {filteredOverviewRefs.map((r) => {
                  const hasDue = r.due > 0;
                  return (
                    <div
                      key={r.referenceId}
                      className={`flex flex-col justify-between rounded-2xl border border-subtle border-l-4 bg-surface p-4 shadow-[0_2px_8px_rgba(15,23,42,0.04)] transition-shadow duration-150 hover:shadow-[0_8px_20px_-8px_rgba(15,23,42,0.12)] ${
                        hasDue ? "border-l-danger" : "border-l-success"
                      }`}
                    >
                      {/* Clean Header: Initials + Name (No Phone) + History */}
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex min-w-0 items-center gap-3">
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold tracking-wide ${
                              hasDue
                                ? "border border-[var(--danger-border)] bg-danger-soft text-danger-soft-fg"
                                : "border border-[var(--success-border)] bg-success-soft text-success-soft-fg"
                            }`}
                          >
                            {getInitials(r.name)}
                          </div>
                          <div className="truncate text-[15px] font-bold text-ink">{r.name}</div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setHistoryRefModal({
                              referenceId: r.referenceId,
                              scope: "ALL_TIME",
                            })
                          }
                          className="shrink-0"
                        >
                          <History className="h-3.5 w-3.5" />
                          <span>History</span>
                        </Button>
                      </div>

                      {/* 3 Clean Separate Daily Metric Boxes: Today Passengers | Bill | Cash Receive */}
                      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                        <div className="flex flex-col justify-between rounded-xl border border-subtle/80 bg-surface-alt px-2 py-2.5">
                          <div className="text-[11px] font-semibold leading-tight text-muted">
                            Today Passengers
                          </div>
                          <div className="mt-1.5 font-sans text-[17px] font-bold leading-6 text-ink tabular-nums">
                            {fmtCount(r.todayPassengers ?? 0)}
                          </div>
                        </div>
                        <div className="flex flex-col justify-between rounded-xl border border-[#DBEAFE] bg-[#F8FBFF] px-2 py-2.5">
                          <div className="text-[11px] font-semibold leading-tight text-[#003B8E]">
                            Bill
                          </div>
                          <div className="mt-1.5 whitespace-nowrap font-sans text-[15px] font-bold leading-6 text-[#003B8E] tabular-nums">
                            {fmtMoney(r.todayBilling ?? 0)}
                          </div>
                        </div>
                        <div className="flex flex-col justify-between rounded-xl border border-[#D1FAE5] bg-[#F6FEF9] px-2 py-2.5">
                          <div className="text-[11px] font-semibold leading-tight text-[#065F46]">
                            Cash Receive
                          </div>
                          <div className="mt-1.5 whitespace-nowrap font-sans text-[15px] font-bold leading-6 text-[#065F46] tabular-nums">
                            {fmtMoney(r.todayCollection ?? 0)}
                          </div>
                        </div>
                      </div>

                      {/* Prominent Separate Total DUE Box (Easy to Read at a Glance) */}
                      <div
                        className={`mt-3 flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                          hasDue
                            ? "border-[var(--danger-border)] bg-danger-soft text-[#991B1B]"
                            : "border-[var(--success-border)] bg-success-soft text-[#065F46]"
                        }`}
                      >
                        <span className="text-xs font-bold uppercase tracking-[0.04em]">
                          {hasDue ? "Total DUE" : "Cleared · Total DUE"}
                        </span>
                        <strong className="font-sans text-[17px] font-extrabold leading-none tabular-nums">
                          {fmtMoney(r.due)}
                        </strong>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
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
                  className="font-mono font-medium tabular-nums"
                  required
                />
                <Button type="submit" disabled={entrySaving} className="w-full">
                  {entrySaving
                    ? "Saving..."
                    : previewEntryTotal !== null
                      ? `Save (${fmtMoney(previewEntryTotal)})`
                      : "Save"}
                </Button>
              </form>
            </Card>
          )}

          <Card title="Account Entries" noPadding className="hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="border-b border-subtle bg-surface-alt">
                  <tr>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Date
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Reference
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Medical Type
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                      Passengers
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                      Total Bill
                    </th>
                    {canManage && (
                      <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                        Action
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle/70 text-sm">
                  {(entriesQ.data?.entries ?? []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted">
                        No entries yet.
                      </td>
                    </tr>
                  )}
                  {(entriesQ.data?.entries ?? []).map((row) => (
                    <tr
                      key={row.id}
                      className="transition-colors duration-100 hover:bg-surface-alt/70"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] font-medium text-muted tabular-nums">
                        {isoToShortDotDate(row.businessDate)}
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">{row.referenceName}</td>
                      <td className="px-4 py-3 text-ink">{row.medicalTypeName}</td>
                      <td className="px-4 py-3 text-right font-sans text-[15px] font-semibold text-ink tabular-nums">
                        {fmtCount(row.passengerCount)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-sans text-[16px] font-bold tracking-[-0.01em] text-[#003B8E] tabular-nums">
                        {fmtMoney(row.totalAmount)}
                      </td>
                      {canManage && (
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              aria-label="Edit entry"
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
                              aria-label="Delete entry"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: "ENTRY",
                                  id: row.id,
                                  date: row.businessDate,
                                  title: `${row.referenceName} — ${row.medicalTypeName}`,
                                  subtitle: `${row.passengerCount} Passengers`,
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

          {/* Mobile Transaction Cards (< md) */}
          <div className="space-y-3 md:hidden">
            {(entriesQ.data?.entries ?? []).length === 0 && (
              <Card className="text-center text-sm text-muted">No entries yet.</Card>
            )}
            {(entriesQ.data?.entries ?? []).map((row) => (
              <div
                key={row.id}
                className="space-y-2.5 rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-ink">
                      {row.referenceName}
                    </div>
                    <div className="text-xs text-muted">
                      {row.medicalTypeName} &middot; {row.passengerCount} Passengers
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-sans text-[16px] font-bold tracking-[-0.01em] text-[#003B8E] tabular-nums">
                      {fmtMoney(row.totalAmount)}
                    </div>
                    <div className="font-mono text-xs text-muted tabular-nums">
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
                      <span>Edit</span>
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
                          subtitle: `${row.passengerCount} Passengers`,
                          amount: row.totalAmount,
                        })
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </Button>
                  </div>
                )}
              </div>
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
                  value={colAmount}
                  onChange={(e) => setColAmount(sanitizeDecimalPositive(e.target.value))}
                  onWheel={(e) => e.currentTarget.blur()}
                  className="font-mono font-medium tabular-nums"
                  required
                />
                <Button type="submit" variant="success" disabled={colSaving} className="w-full">
                  {colSaving ? "Saving..." : "Save Cash"}
                </Button>
              </form>
            </Card>
          )}

          <Card title="Cash Collection History" noPadding className="hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="border-b border-subtle bg-surface-alt">
                  <tr>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Date
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Reference
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                      Amount
                    </th>
                    {canManage && (
                      <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                        Action
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle/70 text-sm">
                  {(collectionsQ.data?.collections ?? []).length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-sm text-muted">
                        No cash collections yet.
                      </td>
                    </tr>
                  )}
                  {(collectionsQ.data?.collections ?? []).map((row) => (
                    <tr
                      key={row.id}
                      className="transition-colors duration-100 hover:bg-surface-alt/70"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] font-medium text-muted tabular-nums">
                        {isoToShortDotDate(row.paymentDate)}
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">{row.referenceName}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-sans text-[16px] font-bold tracking-[-0.01em] text-[#065F46] tabular-nums">
                        {fmtMoney(row.amount)}
                      </td>
                      {canManage && (
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              aria-label="Edit collection"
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
                              aria-label="Delete collection"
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
            {(collectionsQ.data?.collections ?? []).length === 0 && (
              <Card className="text-center text-sm text-muted">No cash collections yet.</Card>
            )}
            {(collectionsQ.data?.collections ?? []).map((row) => (
              <div
                key={row.id}
                className="space-y-2.5 rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="truncate text-sm font-semibold text-ink">{row.referenceName}</div>
                  <div className="shrink-0 text-right">
                    <div className="font-sans text-[16px] font-bold tracking-[-0.01em] text-[#065F46] tabular-nums">
                      {fmtMoney(row.amount)}
                    </div>
                    <div className="font-mono text-xs text-muted tabular-nums">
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
                      <span>Edit</span>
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
                      <span>Delete</span>
                    </Button>
                  </div>
                )}
              </div>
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
                  value={expAmount}
                  onChange={(e) => setExpAmount(sanitizeDecimalPositive(e.target.value))}
                  onWheel={(e) => e.currentTarget.blur()}
                  className="font-mono font-medium tabular-nums"
                  required
                />
                <Button type="submit" variant="danger" disabled={expSaving} className="w-full">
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

          <Card title="Expense History" noPadding className="hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="border-b border-subtle bg-surface-alt">
                  <tr>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Date
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold tracking-[0.01em] text-muted">
                      Description
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                      Amount
                    </th>
                    {canManage && (
                      <th className="px-4 py-3 text-right text-xs font-semibold tracking-[0.01em] text-muted">
                        Action
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle/70 text-sm">
                  {(expensesQ.data?.expenses ?? []).length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-sm text-muted">
                        No expenses yet.
                      </td>
                    </tr>
                  )}
                  {(expensesQ.data?.expenses ?? []).map((row) => {
                    const isHr = row.sourceType !== "MANUAL";
                    return (
                      <tr
                        key={row.id}
                        className="transition-colors duration-100 hover:bg-surface-alt/70"
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] font-medium text-muted tabular-nums">
                          {isoToShortDotDate(row.expenseDate)}
                        </td>
                        <td className="px-4 py-3 font-medium text-ink">
                          <span>{row.description}</span>
                          {isHr && (
                            <span className="ml-2 inline-block align-middle">
                              <Badge tone="neutral">
                                {row.sourceType === "HR_ADVANCE" ? "HR Advance" : "HR Salary"}
                              </Badge>
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-sans text-[16px] font-bold tracking-[-0.01em] text-[#991B1B] tabular-nums">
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
            {(expensesQ.data?.expenses ?? []).length === 0 && (
              <Card className="text-center text-sm text-muted">No expenses yet.</Card>
            )}
            {(expensesQ.data?.expenses ?? []).map((row) => {
              const isHr = row.sourceType !== "MANUAL";
              return (
                <div
                  key={row.id}
                  className="space-y-2.5 rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink">{row.description}</div>
                      {isHr && (
                        <div className="mt-1">
                          <Badge tone="neutral">
                            {row.sourceType === "HR_ADVANCE" ? "HR Advance" : "HR Salary"}
                          </Badge>
                        </div>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-sans text-[16px] font-bold tracking-[-0.01em] text-[#991B1B] tabular-nums">
                        {fmtMoney(row.amount)}
                      </div>
                      <div className="font-mono text-xs text-muted tabular-nums">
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
                        <span>Edit</span>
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
                        <span>Delete</span>
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================== 5. HISTORY (Highlighted All-Time Cards + Normal Profit + Clear Reference Checkout) ===================== */}
      {tab === "HISTORY" && (
        <div className="space-y-5">
          {/* Always-Shown Top 3 Highlighted All-Time Summary Cards */}
          <section aria-label="All-Time Financial Summary" className="grid gap-4 sm:grid-cols-3">
            {/* Total Passengers — Medical Blue Gradient */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#003580] via-[#0047AB] to-[#1D6CE0] p-5 text-white shadow-[0_12px_28px_-10px_rgba(0,71,171,0.48)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-white/10"
              />
              <div className="relative flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-[0.06em] text-blue-100/90">
                    Total Passengers
                  </div>
                  <div className="mt-2 font-headline text-[30px] leading-9 text-white tabular-nums">
                    {fmtCount(hist?.overall.totalPassengers ?? 0)}
                  </div>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 backdrop-blur-sm">
                  <Users className="h-5 w-5 text-white" aria-hidden="true" />
                </div>
              </div>
            </div>

            {/* Total DUE — Clinical Crimson Gradient */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#991B1B] via-[#B91C1C] to-[#DC2626] p-5 text-white shadow-[0_12px_28px_-10px_rgba(185,28,28,0.46)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-white/10"
              />
              <div className="relative flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-[0.06em] text-red-100/90">
                    Total DUE
                  </div>
                  <div className="mt-2 font-headline text-[30px] leading-9 text-white tabular-nums">
                    {fmtMoney(hist?.overall.totalDue ?? 0)}
                  </div>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 backdrop-blur-sm">
                  <Receipt className="h-5 w-5 text-white" aria-hidden="true" />
                </div>
              </div>
            </div>

            {/* Total Cash Now — Clinical Emerald Gradient */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#045E41] via-[#057A55] to-[#0E9F6E] p-5 text-white shadow-[0_12px_28px_-10px_rgba(5,122,85,0.46)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-white/10"
              />
              <div className="relative flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-[0.06em] text-emerald-100/90">
                    Total Cash Now
                  </div>
                  <div className="mt-2 font-headline text-[30px] leading-9 text-white tabular-nums">
                    {fmtMoney(hist?.overall.totalCashInHand ?? 0)}
                  </div>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 backdrop-blur-sm">
                  <Wallet className="h-5 w-5 text-white" aria-hidden="true" />
                </div>
              </div>
            </div>
          </section>

          {/* Unified 38px Mode Selector: Year / Month / Date */}
          <div className="rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {(["year", "month", "date"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setHistoryMode(m)}
                    className={`inline-flex h-[38px] items-center justify-center rounded-lg px-4 text-sm font-semibold capitalize transition-colors duration-150 ${
                      historyMode === m
                        ? "bg-accent text-accent-fg shadow-[0_1px_2px_rgba(0,71,171,0.20)]"
                        : "border border-subtle bg-surface text-ink hover:bg-surface-alt"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {historyPeriodDisplay && (
                  <Badge tone="info" dot={false}>
                    Viewing {historyModeLabel}: {historyPeriodDisplay}
                  </Badge>
                )}
                {historyMode === "year" && (
                  <select
                    aria-label="History Year"
                    value={historyYear}
                    onChange={(e) => setHistoryYear(e.target.value)}
                    className="h-[38px] rounded-lg border border-subtle bg-surface px-3 text-sm font-medium text-ink tabular-nums outline-none transition-colors duration-150 focus:border-accent focus:ring-2 focus:ring-accent/20"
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
                    aria-label="History Month"
                    value={historyMonth}
                    onChange={(e) => setHistoryMonth(e.target.value)}
                    className="h-[38px] rounded-lg border border-subtle bg-surface px-3 text-sm font-medium text-ink tabular-nums outline-none transition-colors duration-150 focus:border-accent focus:ring-2 focus:ring-accent/20"
                  />
                )}
                {historyMode === "date" && (
                  <input
                    type="date"
                    aria-label="History Date"
                    value={historyDate}
                    onChange={(e) => setHistoryDate(e.target.value)}
                    className="h-[38px] rounded-lg border border-subtle bg-surface px-3 text-sm font-medium text-ink tabular-nums outline-none transition-colors duration-150 focus:border-accent focus:ring-2 focus:ring-accent/20"
                  />
                )}
              </div>
            </div>
          </div>

          {hist && (
            <>
              {/* 5 Normal Period Metric Cards (Profit Normal + BILL Label) */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="h-1 w-full bg-[#1D6CE0]" aria-hidden="true" />
                  <div className="p-4">
                    <div className="text-xs font-semibold text-muted">
                      Passengers ({hist.label})
                    </div>
                    <div className="mt-1.5 font-headline text-[24px] leading-8 text-ink tabular-nums">
                      {fmtCount(hist.period.totalPassengers)}
                    </div>
                  </div>
                </div>

                <div className="overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="h-1 w-full bg-accent" aria-hidden="true" />
                  <div className="p-4">
                    <div className="text-xs font-bold uppercase tracking-[0.04em] text-accent">
                      BILL
                    </div>
                    <div className="mt-1.5 font-headline text-[24px] leading-8 text-accent tabular-nums">
                      {fmtMoney(hist.period.totalBilling)}
                    </div>
                  </div>
                </div>

                <div className="overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="h-1 w-full bg-success" aria-hidden="true" />
                  <div className="p-4">
                    <div className="text-xs font-semibold text-success">Cash Collected</div>
                    <div className="mt-1.5 font-headline text-[24px] leading-8 text-success tabular-nums">
                      {fmtMoney(hist.period.totalCollection)}
                    </div>
                  </div>
                </div>

                <div className="overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="h-1 w-full bg-danger" aria-hidden="true" />
                  <div className="p-4">
                    <div className="text-xs font-semibold text-danger">Expense</div>
                    <div className="mt-1.5 font-headline text-[24px] leading-8 text-danger tabular-nums">
                      {fmtMoney(hist.period.totalExpense)}
                    </div>
                  </div>
                </div>

                {/* Profit (Cash) as a clean normal card */}
                <div className="overflow-hidden rounded-xl border border-subtle bg-surface shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div
                    className={`h-1 w-full ${hist.period.profit >= 0 ? "bg-teal" : "bg-danger"}`}
                    aria-hidden="true"
                  />
                  <div className="p-4">
                    <div className="flex items-center gap-1 text-xs font-semibold text-teal">
                      <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Profit (Cash)</span>
                    </div>
                    <div
                      className={`mt-1.5 font-headline text-[24px] leading-8 tabular-nums ${
                        hist.period.profit >= 0 ? "text-teal" : "text-danger"
                      }`}
                    >
                      {fmtMoney(hist.period.profit)}
                    </div>
                    <div className="mt-0.5 text-[11px] font-medium text-muted tabular-nums">
                      Expected: {fmtMoney(hist.period.expectedProfit)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Lightweight Pure-CSS Horizontal Period Breakdown Bar */}
              <Card title={`Period Breakdown (${hist.label})`}>
                <div className="space-y-3">
                  {[
                    {
                      label: "BILL",
                      value: hist.period.totalBilling,
                      pct: Math.round((hist.period.totalBilling / breakdownBase) * 100),
                      barClass: "bg-accent",
                      textClass: "text-[#003B8E]",
                    },
                    {
                      label: "Cash Collected",
                      value: hist.period.totalCollection,
                      pct: Math.round((hist.period.totalCollection / breakdownBase) * 100),
                      barClass: "bg-success",
                      textClass: "text-[#065F46]",
                    },
                    {
                      label: "Expense",
                      value: hist.period.totalExpense,
                      pct: Math.round((hist.period.totalExpense / breakdownBase) * 100),
                      barClass: "bg-danger",
                      textClass: "text-[#991B1B]",
                    },
                  ].map((item) => (
                    <div key={item.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="font-semibold text-ink">{item.label}</span>
                        <span className={`font-sans text-[14px] font-bold ${item.textClass}`}>
                          {fmtMoney(item.value)}
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${item.barClass}`}
                          style={{
                            width: `${item.value > 0 ? Math.max(3, Math.min(100, item.pct)) : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Upgraded Clear Reference Details Checkout Ledger (Filter + Search + Zebra Table + Mobile Cards) */}
              <div className="space-y-3">
                {/* Checkout Header Toolbar */}
                <div className="rounded-xl border border-subtle bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="font-headline text-[17px] leading-6 text-ink">
                        Reference Details
                      </h2>
                      <Badge tone="info" dot={false}>
                        {historyModeLabel}: {historyPeriodDisplay}
                      </Badge>
                      <Badge tone="neutral">
                        {filteredHistoryRefs.length} / {allHistoryRefs.length}
                      </Badge>
                    </div>

                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                      <div
                        role="group"
                        aria-label="Filter history references"
                        className="flex flex-wrap gap-1.5"
                      >
                        {(
                          [
                            { id: "ALL", label: "All", count: allHistoryRefs.length },
                            {
                              id: "ACTIVE",
                              label: "Active in Period",
                              count: activeHistoryRefCount,
                            },
                            { id: "HAS_DUE", label: "Has Due", count: dueHistoryRefCount },
                          ] as const
                        ).map((pill) => {
                          const active = histRefFilter === pill.id;
                          return (
                            <button
                              key={pill.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setHistRefFilter(pill.id)}
                              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors duration-150 ${
                                active
                                  ? "border-accent bg-accent text-white shadow-sm"
                                  : "border-subtle bg-surface text-muted hover:bg-surface-alt hover:text-ink"
                              }`}
                            >
                              <span>{pill.label}</span>
                              <span
                                className={`rounded-full px-1.5 py-0.5 font-mono text-[10.5px] leading-none tabular-nums ${
                                  active ? "bg-white/20 text-white" : "bg-surface-alt text-muted"
                                }`}
                              >
                                {pill.count}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="relative sm:w-52">
                        <Search
                          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={histRefSearch}
                          onChange={(e) => setHistRefSearch(e.target.value)}
                          placeholder="Search reference..."
                          className="h-8 w-full rounded-lg border border-subtle bg-surface-alt pl-8 pr-3 text-xs text-ink placeholder:text-muted/65 outline-none transition-colors focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Desktop Zebra-Striped Clear Checkout Table (Period Balance Removed) */}
                <Card noPadding className="hidden md:block">
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead className="border-b border-subtle bg-surface-alt">
                        <tr>
                          <th className="px-4 py-3 text-xs font-bold uppercase tracking-[0.04em] text-muted">
                            Reference
                          </th>
                          <th className="px-4 py-3 text-right text-xs font-bold uppercase tracking-[0.04em] text-muted">
                            Passengers
                          </th>
                          <th className="px-4 py-3 text-right text-xs font-bold uppercase tracking-[0.04em] text-muted">
                            Bill
                          </th>
                          <th className="px-4 py-3 text-right text-xs font-bold uppercase tracking-[0.04em] text-muted">
                            Cash Receive
                          </th>
                          <th className="px-4 py-3 text-right text-xs font-bold uppercase tracking-[0.04em] text-muted">
                            Total DUE
                          </th>
                          <th className="px-4 py-3 text-right text-xs font-bold uppercase tracking-[0.04em] text-muted">
                            Ledger
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-subtle/80 text-sm">
                        {filteredHistoryRefs.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted">
                              No references match this filter.
                            </td>
                          </tr>
                        ) : (
                          filteredHistoryRefs.map((r) => {
                            const hasDue = r.currentDue > 0;
                            return (
                              <tr
                                key={r.referenceId}
                                className="odd:bg-white even:bg-[#F8FAFC] transition-colors duration-100 hover:bg-[#EFF6FF]/60"
                              >
                                <td className="px-4 py-3.5">
                                  <div className="flex items-center gap-2.5">
                                    <span
                                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                                        hasDue
                                          ? "border border-[var(--danger-border)] bg-danger-soft text-danger-soft-fg"
                                          : "border border-[var(--success-border)] bg-success-soft text-success-soft-fg"
                                      }`}
                                    >
                                      {getInitials(r.name)}
                                    </span>
                                    <span className="font-semibold text-ink">{r.name}</span>
                                  </div>
                                </td>
                                <td className="px-4 py-3.5 text-right">
                                  <span className="inline-flex min-w-[36px] justify-center rounded-md border border-subtle bg-surface px-2 py-0.5 font-sans text-[14px] font-bold text-ink tabular-nums">
                                    {fmtCount(r.passengers)}
                                  </span>
                                </td>
                                <td className="whitespace-nowrap px-4 py-3.5 text-right font-sans text-[15px] font-bold text-[#003B8E] tabular-nums">
                                  {fmtMoney(r.billing)}
                                </td>
                                <td className="whitespace-nowrap px-4 py-3.5 text-right font-sans text-[15px] font-bold text-[#065F46] tabular-nums">
                                  {fmtMoney(r.collection)}
                                </td>
                                <td className="whitespace-nowrap px-4 py-3.5 text-right">
                                  <span
                                    className={`inline-flex items-center rounded-lg border px-2.5 py-1 font-sans text-[15px] font-extrabold tabular-nums ${
                                      hasDue
                                        ? "border-[var(--danger-border)] bg-danger-soft text-[#991B1B]"
                                        : "border-[var(--success-border)] bg-success-soft text-[#065F46]"
                                    }`}
                                  >
                                    {fmtMoney(r.currentDue)}
                                  </span>
                                </td>
                                <td className="whitespace-nowrap px-4 py-3.5 text-right">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    onClick={() =>
                                      setHistoryRefModal({
                                        referenceId: r.referenceId,
                                        scope: "PERIOD",
                                        modeLabel: historyModeLabel,
                                        periodDisplay: historyPeriodDisplay,
                                        startDate: hist.startDate,
                                        endDate: hist.endDate,
                                        periodStats: {
                                          passengers: r.passengers,
                                          billing: r.billing,
                                          collection: r.collection,
                                        },
                                      })
                                    }
                                  >
                                    <History className="h-3.5 w-3.5" />
                                    <span>View</span>
                                  </Button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-subtle bg-surface-alt px-4 py-2.5 text-xs font-semibold text-muted">
                    <span>
                      Showing <strong className="text-ink">{historyModeLabel}</strong> History:{" "}
                      <strong className="text-accent">{historyPeriodDisplay}</strong>
                    </span>
                    <span className="font-mono tabular-nums">
                      {isoToShortDotDate(hist.startDate)}
                      {hist.startDate !== hist.endDate
                        ? ` – ${isoToShortDotDate(hist.endDate)}`
                        : ""}
                    </span>
                  </div>
                </Card>

                {/* Mobile Checkout Cards (< md, Period Balance & Totals Row Removed) */}
                <div className="space-y-3 md:hidden">
                  {filteredHistoryRefs.length === 0 ? (
                    <Card className="text-center text-sm text-muted">
                      No references match this filter.
                    </Card>
                  ) : (
                    <>
                      {filteredHistoryRefs.map((r) => {
                        const hasDue = r.currentDue > 0;
                        return (
                          <div
                            key={r.referenceId}
                            className={`space-y-3 rounded-xl border border-subtle border-l-4 bg-surface p-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] ${
                              hasDue ? "border-l-danger" : "border-l-success"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="truncate text-[15px] font-bold text-ink">
                                  {r.name}
                                </div>
                                <div className="mt-0.5 text-xs font-semibold text-muted tabular-nums">
                                  {fmtCount(r.passengers)} Passengers
                                </div>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                  setHistoryRefModal({
                                    referenceId: r.referenceId,
                                    scope: "PERIOD",
                                    modeLabel: historyModeLabel,
                                    periodDisplay: historyPeriodDisplay,
                                    startDate: hist.startDate,
                                    endDate: hist.endDate,
                                    periodStats: {
                                      passengers: r.passengers,
                                      billing: r.billing,
                                      collection: r.collection,
                                    },
                                  })
                                }
                              >
                                <History className="h-3.5 w-3.5" />
                                <span>View</span>
                              </Button>
                            </div>

                            <div className="grid grid-cols-3 gap-2 rounded-xl border border-subtle/80 bg-surface-alt p-3 text-center text-xs tabular-nums">
                              <div>
                                <div className="text-muted">Bill</div>
                                <div className="mt-0.5 whitespace-nowrap font-sans text-[14px] font-bold text-[#003B8E]">
                                  {fmtMoney(r.billing)}
                                </div>
                              </div>
                              <div>
                                <div className="text-muted">Cash Receive</div>
                                <div className="mt-0.5 whitespace-nowrap font-sans text-[14px] font-bold text-[#065F46]">
                                  {fmtMoney(r.collection)}
                                </div>
                              </div>
                              <div>
                                <div className="text-muted">Total DUE</div>
                                <div
                                  className={`mt-0.5 whitespace-nowrap font-sans text-[14px] font-extrabold ${
                                    hasDue ? "text-[#991B1B]" : "text-[#065F46]"
                                  }`}
                                >
                                  {fmtMoney(r.currentDue)}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ===================== Daily Passenger Breakdown Modal ===================== */}
      <Modal
        open={dailyDetailsOpen}
        maxWidthClass="max-w-lg"
        title={`Daily Passenger Breakdown (${selectedDate ? isoToShortDotDate(selectedDate) : "..."})`}
        onClose={() => setDailyDetailsOpen(false)}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="rounded-xl border border-subtle bg-surface-alt p-3">
              <div className="text-xs font-semibold text-muted">Today Passengers</div>
              <div className="mt-1 font-headline text-[22px] leading-7 text-ink tabular-nums">
                {fmtCount(ov?.daily.totalPassengers ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--accent-border)] bg-accent-soft p-3">
              <div className="text-xs font-semibold text-accent-soft-fg">Total Bill</div>
              <div className="mt-1 font-headline text-[22px] leading-7 text-accent tabular-nums">
                {fmtMoney(ov?.daily.totalBilling ?? 0)}
              </div>
            </div>
          </div>

          {(ov?.daily.passengersByType ?? []).length === 0 ? (
            <div className="rounded-xl border border-dashed border-subtle py-8 text-center text-sm text-muted">
              No passenger entries recorded on this date.
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-subtle">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-subtle bg-surface-alt text-xs font-semibold text-muted">
                  <tr>
                    <th className="px-4 py-2.5">Medical Type</th>
                    <th className="px-4 py-2.5 text-right">Passengers</th>
                    <th className="px-4 py-2.5 text-right">Bill</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle/70">
                  {(ov?.daily.passengersByType ?? []).map((t) => (
                    <tr key={t.medicalTypeId} className="hover:bg-surface-alt/50">
                      <td className="px-4 py-2.5 font-medium text-ink">{t.medicalTypeName}</td>
                      <td className="px-4 py-2.5 text-right font-sans text-[15px] font-semibold text-ink tabular-nums">
                        {fmtCount(t.passengers)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-sans text-[15px] font-bold text-[#003B8E] tabular-nums">
                        {fmtMoney(t.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 border-subtle bg-surface-alt font-bold">
                  <tr>
                    <td className="px-4 py-2.5 text-ink">Total</td>
                    <td className="px-4 py-2.5 text-right font-sans text-[15px] font-extrabold text-ink tabular-nums">
                      {fmtCount(ov?.daily.totalPassengers ?? 0)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-sans text-[15px] font-extrabold text-[#003B8E] tabular-nums">
                      {fmtMoney(ov?.daily.totalBilling ?? 0)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          <div className="flex justify-end pt-1">
            <Button type="button" variant="secondary" onClick={() => setDailyDetailsOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>

      {/* ===================== Permanent Delete Confirmation Modal ===================== */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Delete Transaction Permanently?"
        onClose={() => !deleting && setDeleteTarget(null)}
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--danger-border)] bg-danger-soft p-4 text-sm text-danger-soft-fg">
              <div className="font-semibold">{deleteTarget.title}</div>
              <div className="mt-1 text-xs opacity-90">
                {isoToShortDotDate(deleteTarget.date)} &middot; {deleteTarget.subtitle}
              </div>
              <div className="mt-2 font-sans text-[17px] font-extrabold tabular-nums">
                {fmtMoney(deleteTarget.amount)}
              </div>
            </div>
            <p className="text-xs text-muted">
              {deleteTarget.isHrLinked
                ? "Deleting this HR-linked expense will permanently remove it, recalculate all Accounts totals, and revert the linked salary/advance inside the HR module."
                : "This transaction will be permanently deleted and all Accounts totals (Cash, Due, Overview, and History) will recalculate immediately."}
            </p>
            <div className="flex justify-end gap-2 pt-1">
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
                <span>{deleting ? "Deleting..." : "Delete Permanently"}</span>
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ===================== Reference History Modal (All-Time from Overview vs Selected Period from History) ===================== */}
      <Modal
        open={Boolean(historyRefModal)}
        title={
          historyRefModal?.scope === "PERIOD"
            ? `${refHistoryQ.data?.reference.name ?? "..."} — ${historyRefModal.modeLabel}: ${historyRefModal.periodDisplay}`
            : `History: ${refHistoryQ.data?.reference.name ?? "..."} (All-Time)`
        }
        onClose={() => setHistoryRefModal(null)}
      >
        {refHistoryQ.data &&
          historyRefModal &&
          (() => {
            const isPeriod = historyRefModal.scope === "PERIOD";
            const start = historyRefModal.startDate ?? "";
            const end = historyRefModal.endDate ?? "";
            const visibleCollections = isPeriod
              ? refHistoryQ.data.collections.filter(
                  (c) => c.paymentDate >= start && c.paymentDate <= end
                )
              : refHistoryQ.data.collections;
            const visibleEntries = isPeriod
              ? refHistoryQ.data.entries.filter(
                  (en) => en.businessDate >= start && en.businessDate <= end
                )
              : refHistoryQ.data.entries;

            return (
              <div className="space-y-4">
                {isPeriod ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--accent-border)] bg-accent-soft px-3.5 py-2 text-xs font-semibold text-accent-soft-fg">
                      <span>
                        {historyRefModal.modeLabel} History:{" "}
                        <strong>{historyRefModal.periodDisplay}</strong>
                      </span>
                      {start && end && (
                        <span className="font-mono tabular-nums">
                          {isoToShortDotDate(start)}
                          {start !== end ? ` – ${isoToShortDotDate(end)}` : ""}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                      <div className="rounded-lg border border-subtle bg-surface-alt p-2.5">
                        <div className="text-muted">Passengers</div>
                        <div className="mt-0.5 font-sans text-[16px] font-bold text-ink tabular-nums">
                          {fmtCount(historyRefModal.periodStats?.passengers ?? 0)}
                        </div>
                      </div>
                      <div className="rounded-lg border border-[#DBEAFE] bg-[#F8FBFF] p-2.5">
                        <div className="text-[#003B8E]">Bill</div>
                        <div className="mt-0.5 font-sans text-[15px] font-bold text-[#003B8E] tabular-nums">
                          {fmtMoney(historyRefModal.periodStats?.billing ?? 0)}
                        </div>
                      </div>
                      <div className="rounded-lg border border-[#D1FAE5] bg-[#F6FEF9] p-2.5">
                        <div className="text-[#065F46]">Cash Receive</div>
                        <div className="mt-0.5 font-sans text-[15px] font-bold text-[#065F46] tabular-nums">
                          {fmtMoney(historyRefModal.periodStats?.collection ?? 0)}
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                    <div className="rounded-lg border border-subtle bg-surface-alt p-2.5">
                      <div className="text-muted">Total Bill</div>
                      <div className="mt-0.5 font-sans text-[15px] font-bold text-ink tabular-nums">
                        {fmtMoney(refHistoryQ.data.summary.totalBill)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-subtle bg-surface-alt p-2.5">
                      <div className="text-muted">Cash Receive</div>
                      <div className="mt-0.5 font-sans text-[15px] font-bold text-[#065F46] tabular-nums">
                        {fmtMoney(refHistoryQ.data.summary.totalPaid)}
                      </div>
                    </div>
                    <div
                      className={`rounded-lg border p-2.5 ${
                        refHistoryQ.data.summary.due > 0
                          ? "border-[var(--danger-border)] bg-danger-soft text-[#991B1B]"
                          : "border-[var(--success-border)] bg-success-soft text-[#065F46]"
                      }`}
                    >
                      <div>Total DUE</div>
                      <div className="mt-0.5 font-sans text-[15px] font-extrabold tabular-nums">
                        {fmtMoney(refHistoryQ.data.summary.due)}
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <div className="mb-1.5 text-xs font-semibold tracking-[0.01em] text-muted">
                    Cash Collections{isPeriod ? ` (${historyRefModal.periodDisplay})` : ""}
                  </div>
                  {visibleCollections.length === 0 ? (
                    <div className="text-xs text-muted">
                      {isPeriod
                        ? `No collections recorded in ${historyRefModal.periodDisplay}.`
                        : "No collections recorded."}
                    </div>
                  ) : (
                    <div className="max-h-40 divide-y divide-subtle/70 overflow-y-auto rounded-lg border border-subtle text-xs">
                      {visibleCollections.map((c) => (
                        <div key={c.id} className="flex items-center justify-between px-3 py-2">
                          <span className="font-mono text-muted tabular-nums">
                            {isoToShortDotDate(c.paymentDate)}
                          </span>
                          <span className="font-sans text-[14px] font-bold text-[#065F46] tabular-nums">
                            {fmtMoney(c.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-semibold tracking-[0.01em] text-muted">
                    Account Entries{isPeriod ? ` (${historyRefModal.periodDisplay})` : ""}
                  </div>
                  {visibleEntries.length === 0 ? (
                    <div className="text-xs text-muted">
                      {isPeriod
                        ? `No entries recorded in ${historyRefModal.periodDisplay}.`
                        : "No entries recorded."}
                    </div>
                  ) : (
                    <div className="max-h-40 divide-y divide-subtle/70 overflow-y-auto rounded-lg border border-subtle text-xs">
                      {visibleEntries.map((en) => (
                        <div key={en.id} className="flex items-center justify-between px-3 py-2">
                          <span className="text-ink">
                            <span className="font-mono text-muted tabular-nums">
                              {isoToShortDotDate(en.businessDate)}
                            </span>{" "}
                            &middot; {en.medicalTypeName} ({en.passengerCount} Passengers)
                          </span>
                          <span className="font-sans text-[14px] font-bold text-[#003B8E] tabular-nums">
                            {fmtMoney(en.totalAmount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
      </Modal>

      {/* ===================== Edit Entry Modal ===================== */}
      <Modal
        open={Boolean(editingEntry)}
        title="Edit Account Entry"
        onClose={() => setEditingEntry(null)}
      >
        {editingEntry && (
          <form onSubmit={handleSaveEntryEdit} className="space-y-3.5">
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
              className="font-mono font-medium tabular-nums"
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
          <form onSubmit={handleSaveColEdit} className="space-y-3.5">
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
              className="font-mono font-medium tabular-nums"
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
          <form onSubmit={handleSaveExpEdit} className="space-y-3.5">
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
              className="font-mono font-medium tabular-nums"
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
