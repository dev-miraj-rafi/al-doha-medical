import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  COLLECTION_SOURCES,
  EXPENSE_PAYMENT_STATUSES,
  PERMISSIONS,
} from "@aldoha/shared";
import { CalendarClock, Eye, Lock, Plus, RotateCcw, Trash2, Unlock } from "lucide-react";
import { Alert, Badge, Button, Card, Input, Modal, Select } from "../components/ui/Primitives";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";

type AccountsTab =
  | "overview"
  | "daily-counts"
  | "payments"
  | "references"
  | "expenses"
  | "daily-closing";

interface MasterRefItem {
  id: string;
  name: string;
  officeName: string | null;
  isActive: boolean;
}

interface MasterMedicalTypeItem {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

interface ChargeItem {
  id: string;
  chargeNo: string;
  chargeSource: "DAILY_COUNT" | "OTHER_SELF_TEST" | "REVERSAL";
  businessDate: string;
  referenceId: string | null;
  referenceName: string | null;
  serviceLabel: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  description: string | null;
  isReversal: boolean;
  reversesChargeNo: string | null;
  reversedByChargeNo: string | null;
  reversalReason: string | null;
  createdByName: string | null;
}

interface PaymentItem {
  id: string;
  paymentNo: string;
  paymentDate: string;
  referenceId: string | null;
  referenceName: string | null;
  payerName: string;
  collectionSource: "RECEPTION" | "DIRECT_REFERENCE";
  amount: number;
  description: string | null;
  isReversal: boolean;
  reversesPaymentNo: string | null;
  reversedByPaymentNo: string | null;
  reversalReason: string | null;
  receivedByName: string | null;
}

interface ExpenseItem {
  id: string;
  expenseNo: string;
  effectiveBusinessDate: string;
  category: string;
  amount: number;
  description: string;
  paymentStatus: "PAID" | "UNPAID";
  notes: string | null;
  isReversal: boolean;
  reversesExpenseNo: string | null;
  reversedByExpenseNo: string | null;
  reversalReason: string | null;
  recordedByName: string | null;
}

interface RefLedgerRow {
  referenceId: string;
  name: string;
  officeName: string | null;
  phone: string | null;
  isActive: boolean;
  openingBalance: number;
  totalBillings: number;
  totalPayments: number;
  currentDue: number;
  periodBillings: number;
  periodPayments: number;
}

interface RefHistoryResponse {
  reference: {
    id: string;
    name: string;
    officeName: string | null;
    phone: string | null;
    agencyName: string | null;
  };
  summary: {
    openingBalance: number;
    totalBillings: number;
    totalPayments: number;
    currentDue: number;
  };
  medicalTypeSummary: Array<{ label: string; passengerCount: number; amount: number }>;
  ledger: Array<{
    kind: "CHARGE" | "PAYMENT";
    id: string;
    docNo: string;
    date: string;
    label: string;
    quantity: number | null;
    unitPrice: number | null;
    debit: number;
    credit: number;
    runningDue: number;
    isReversal: boolean;
    reversalReason: string | null;
  }>;
}

interface OverviewResponse {
  range: string;
  period: { fromDate: string | null; toDate: string | null };
  totals: {
    billings: number;
    cashReceived: number;
    cashFromReception: number;
    cashFromReferences: number;
    expensesPaid: number;
    expensesUnpaid: number;
    netCashFlow: number;
    totalReferenceOutstanding: number;
  };
  medicalTypeSummary: Array<{ label: string; passengerCount: number; amount: number }>;
  referenceSummary: RefLedgerRow[];
  expenseCategorySummary: Array<{
    category: string;
    paidAmount: number;
    unpaidAmount: number;
    totalAmount: number;
  }>;
  dailyBreakdown: Array<{
    date: string;
    billings: number;
    cashReceived: number;
    expensesPaid: number;
  }>;
}

interface DailyClosingResponse {
  businessDate: string;
  status: "DRAFT" | "REVIEWED" | "CLOSED";
  isClosed: boolean;
  liveMetrics: {
    openingCash: number;
    dailyBillings: number;
    cashFromReception: number;
    cashFromReferences: number;
    totalCashReceived: number;
    totalExpenses: number;
    unpaidExpenses: number;
    otherCashMovement: number;
    expectedCashInHand: number;
    actualCashInHand: number;
    cashDifference: number;
    totalReferenceDue: number;
  };
  closing: {
    status: "DRAFT" | "REVIEWED" | "CLOSED";
    notes: string | null;
    reviewedByName: string | null;
    closedByName: string | null;
    closedAt: string | null;
    reopenedByName: string | null;
    reopenedAt: string | null;
    reopenReason: string | null;
  } | null;
}

function todayYmd(): string {
  return new Date().toISOString().slice(0, 10);
}

function fmtMoney(n: number | undefined | null): string {
  return Number(n ?? 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function AccountsPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();

  const canView = hasPermission(PERMISSIONS.ACCOUNTS_VIEW);
  const canManage = hasPermission(PERMISSIONS.ACCOUNTS_MANAGE);
  const canClose = hasPermission(PERMISSIONS.ACCOUNTS_CLOSE);
  const canReverse = hasPermission(PERMISSIONS.ACCOUNTS_REVERSE);

  const [tab, setTab] = useState<AccountsTab>("overview");
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; message: string } | null>(
    null
  );

  // Overview state
  const [overviewRange, setOverviewRange] = useState<"daily" | "monthly" | "6m" | "all" | "custom">(
    "6m"
  );
  const [overviewDate, setOverviewDate] = useState(todayYmd());
  const [overviewMonth, setOverviewMonth] = useState(todayYmd().slice(0, 7));
  const [overviewFrom, setOverviewFrom] = useState("");
  const [overviewTo, setOverviewTo] = useState("");

  // Daily Count state
  const [dcDate, setDcDate] = useState(todayYmd());
  const [dcMedicalTypeId, setDcMedicalTypeId] = useState("");
  const [dcTotalPassengers, setDcTotalPassengers] = useState("1");
  const [dcNotes, setDcNotes] = useState("");
  const [dcAllocations, setDcAllocations] = useState<
    Array<{ referenceId: string; passengerCount: string; notes: string }>
  >([{ referenceId: "", passengerCount: "1", notes: "" }]);

  // Self-Test / Other charge state
  const [ocDate, setOcDate] = useState(todayYmd());
  const [ocRefId, setOcRefId] = useState("");
  const [ocServiceLabel, setOcServiceLabel] = useState("");
  const [ocQty, setOcQty] = useState("1");
  const [ocUnitPrice, setOcUnitPrice] = useState("");
  const [ocDescription, setOcDescription] = useState("");
  const [ocReasonNotes, setOcReasonNotes] = useState("");

  // Charges filter
  const [chargesFrom, setChargesFrom] = useState("");
  const [chargesTo, setChargesTo] = useState("");

  // Cash Collection state
  const [payDate, setPayDate] = useState(todayYmd());
  const [paySource, setPaySource] = useState<(typeof COLLECTION_SOURCES)[number]>("RECEPTION");
  const [payRefId, setPayRefId] = useState("");
  const [payPayerName, setPayPayerName] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payDesc, setPayDesc] = useState("");

  // Reference Ledger state
  const [refSearch, setRefSearch] = useState("");
  const [selectedRefHistoryId, setSelectedRefHistoryId] = useState<string | null>(null);

  // Expenses state
  const [expDate, setExpDate] = useState(todayYmd());
  const [expCategory, setExpCategory] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expStatus, setExpStatus] = useState<(typeof EXPENSE_PAYMENT_STATUSES)[number]>("PAID");
  const [expDesc, setExpDesc] = useState("");
  const [expNotes, setExpNotes] = useState("");
  const [editDateExpense, setEditDateExpense] = useState<ExpenseItem | null>(null);
  const [editExpenseNewDate, setEditExpenseNewDate] = useState("");
  const [editExpenseReason, setEditExpenseReason] = useState("");

  // Daily Closing state
  const [closingDate, setClosingDate] = useState(todayYmd());
  const [closingOpeningCash, setClosingOpeningCash] = useState("");
  const [closingOtherMove, setClosingOtherMove] = useState("0");
  const [closingActualCash, setClosingActualCash] = useState("");
  const [closingNotes, setClosingNotes] = useState("");
  const [reopenModalOpen, setReopenModalOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");

  // Shared Reversal Modal state
  const [reversalTarget, setReversalTarget] = useState<{
    kind: "charge" | "payment" | "expense";
    id: string;
    label: string;
  } | null>(null);
  const [reversalReason, setReversalReason] = useState("");

  // Master queries
  const refsQuery = useQuery({
    queryKey: ["master", "references"],
    queryFn: () => apiFetch<{ items: MasterRefItem[] }>("/api/master/references"),
    enabled: canView,
  });

  const medTypesQuery = useQuery({
    queryKey: ["master", "medical-types"],
    queryFn: () => apiFetch<{ items: MasterMedicalTypeItem[] }>("/api/master/medical-types"),
    enabled: canView,
  });

  // Accounts queries
  const overviewQuery = useQuery({
    queryKey: [
      "accounts",
      "overview",
      overviewRange,
      overviewDate,
      overviewMonth,
      overviewFrom,
      overviewTo,
    ],
    queryFn: () => {
      const sp = new URLSearchParams({ range: overviewRange });
      if (overviewRange === "daily") sp.set("date", overviewDate);
      if (overviewRange === "monthly") sp.set("month", overviewMonth);
      if (overviewRange === "custom") {
        if (overviewFrom) sp.set("fromDate", overviewFrom);
        if (overviewTo) sp.set("toDate", overviewTo);
      }
      return apiFetch<OverviewResponse>(`/api/accounts/overview?${sp.toString()}`);
    },
    enabled: canView && tab === "overview",
  });

  const chargesQuery = useQuery({
    queryKey: ["accounts", "charges", chargesFrom, chargesTo],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (chargesFrom) sp.set("fromDate", chargesFrom);
      if (chargesTo) sp.set("toDate", chargesTo);
      return apiFetch<{ charges: ChargeItem[] }>(`/api/accounts/charges?${sp.toString()}`);
    },
    enabled: canView && tab === "daily-counts",
  });

  const paymentsQuery = useQuery({
    queryKey: ["accounts", "payments"],
    queryFn: () => apiFetch<{ payments: PaymentItem[] }>("/api/accounts/payments"),
    enabled: canView && tab === "payments",
  });

  const refLedgerQuery = useQuery({
    queryKey: ["accounts", "ref-ledger", refSearch],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (refSearch.trim()) sp.set("search", refSearch.trim());
      return apiFetch<{
        references: RefLedgerRow[];
        totals: {
          openingBalance: number;
          totalBillings: number;
          totalPayments: number;
          currentDue: number;
        };
      }>(`/api/accounts/references/ledger?${sp.toString()}`);
    },
    enabled: canView && tab === "references",
  });

  const refHistoryQuery = useQuery({
    queryKey: ["accounts", "ref-history", selectedRefHistoryId],
    queryFn: () => apiFetch<RefHistoryResponse>(`/api/accounts/references/${selectedRefHistoryId}/history`),
    enabled: canView && Boolean(selectedRefHistoryId),
  });

  const expensesQuery = useQuery({
    queryKey: ["accounts", "expenses"],
    queryFn: () => apiFetch<{ expenses: ExpenseItem[] }>("/api/accounts/expenses"),
    enabled: canView && tab === "expenses",
  });

  const closingQuery = useQuery({
    queryKey: ["accounts", "daily-closing", closingDate],
    queryFn: async () => {
      const data = await apiFetch<DailyClosingResponse>(
        `/api/accounts/daily-closings/${closingDate}`
      );
      setClosingOpeningCash(String(data.liveMetrics.openingCash));
      setClosingOtherMove(String(data.liveMetrics.otherCashMovement));
      setClosingActualCash(String(data.liveMetrics.actualCashInHand));
      setClosingNotes(data.closing?.notes ?? "");
      return data;
    },
    enabled: canView && tab === "daily-closing",
  });

  const invalidateAccounts = () => {
    void qc.invalidateQueries({ queryKey: ["accounts"] });
  };

  // Mutations
  const postDailyCountMut = useMutation({
    mutationFn: () =>
      apiFetch("/api/accounts/daily-counts", {
        method: "POST",
        body: JSON.stringify({
          businessDate: dcDate,
          medicalTypeId: dcMedicalTypeId,
          totalPassengers: Number(dcTotalPassengers),
          notes: dcNotes || null,
          allocations: dcAllocations.map((a) => ({
            referenceId: a.referenceId || null,
            passengerCount: Number(a.passengerCount),
            notes: a.notes || null,
          })),
        }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Daily count batch posted to financial ledger." });
      setDcNotes("");
      invalidateAccounts();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const postOtherChargeMut = useMutation({
    mutationFn: () =>
      apiFetch("/api/accounts/other-charges", {
        method: "POST",
        body: JSON.stringify({
          businessDate: ocDate,
          referenceId: ocRefId || null,
          serviceLabel: ocServiceLabel,
          quantity: Number(ocQty),
          unitPrice: Number(ocUnitPrice),
          description: ocDescription,
          reasonNotes: ocReasonNotes || null,
        }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Other / Self-Test charge recorded." });
      setOcServiceLabel("");
      setOcUnitPrice("");
      setOcDescription("");
      setOcReasonNotes("");
      invalidateAccounts();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const postPaymentMut = useMutation({
    mutationFn: () =>
      apiFetch("/api/accounts/payments", {
        method: "POST",
        body: JSON.stringify({
          paymentDate: payDate,
          collectionSource: paySource,
          referenceId: payRefId || null,
          payerName: payPayerName,
          amount: Number(payAmount),
          description: payDesc || null,
        }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Cash payment recorded in ledger." });
      setPayPayerName("");
      setPayAmount("");
      setPayDesc("");
      invalidateAccounts();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const postExpenseMut = useMutation({
    mutationFn: () =>
      apiFetch("/api/accounts/expenses", {
        method: "POST",
        body: JSON.stringify({
          effectiveBusinessDate: expDate,
          category: expCategory,
          amount: Number(expAmount),
          paymentStatus: expStatus,
          description: expDesc,
          notes: expNotes || null,
        }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Expense recorded." });
      setExpCategory("");
      setExpAmount("");
      setExpDesc("");
      setExpNotes("");
      invalidateAccounts();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const correctExpenseDateMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/accounts/expenses/${editDateExpense!.id}/effective-date`, {
        method: "PATCH",
        body: JSON.stringify({
          effectiveBusinessDate: editExpenseNewDate,
          reason: editExpenseReason,
        }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Expense effective business date updated." });
      setEditDateExpense(null);
      setEditExpenseReason("");
      invalidateAccounts();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const reverseEntryMut = useMutation({
    mutationFn: () => {
      const t = reversalTarget!;
      const path =
        t.kind === "charge"
          ? `/api/accounts/charges/${t.id}/reverse`
          : t.kind === "payment"
            ? `/api/accounts/payments/${t.id}/reverse`
            : `/api/accounts/expenses/${t.id}/reverse`;
      return apiFetch(path, {
        method: "POST",
        body: JSON.stringify({ reason: reversalReason }),
      });
    },
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Contra reversal entry posted and audited." });
      setReversalTarget(null);
      setReversalReason("");
      invalidateAccounts();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const saveClosingMut = useMutation({
    mutationFn: (targetStatus: "DRAFT" | "REVIEWED" | "CLOSED") =>
      apiFetch(`/api/accounts/daily-closings/${closingDate}`, {
        method: "POST",
        body: JSON.stringify({
          openingCash: Number(closingOpeningCash || 0),
          otherCashMovement: Number(closingOtherMove || 0),
          actualCashInHand: Number(closingActualCash || 0),
          notes: closingNotes || null,
          targetStatus,
        }),
      }),
    onSuccess: (_data, targetStatus) => {
      setFeedback({
        tone: "success",
        message: `Daily closing (${closingDate}) saved as ${targetStatus}.`,
      });
      invalidateAccounts();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const reopenClosingMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/accounts/daily-closings/${closingDate}/reopen`, {
        method: "POST",
        body: JSON.stringify({ reason: reopenReason }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: `Daily closing (${closingDate}) reopened.` });
      setReopenModalOpen(false);
      setReopenReason("");
      invalidateAccounts();
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  if (!canView) {
    return (
      <Alert tone="danger">
        Access denied. Accounts & Reconciliation is restricted to Management and Super Admin.
      </Alert>
    );
  }

  const references = refsQuery.data?.items ?? [];
  const medicalTypes = medTypesQuery.data?.items ?? [];
  const allocSum = dcAllocations.reduce((s, r) => s + (Number(r.passengerCount) || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">Accounts & Reconciliation</h1>
          <p className="text-xs text-muted">
            Independent financial ledger · Billings, cash collections, expenses, and daily cash
            closing (no hard deletes).
          </p>
        </div>
      </div>

      {feedback && (
        <Alert tone={feedback.tone}>
          <div className="flex items-center justify-between gap-4">
            <span>{feedback.message}</span>
            <button
              type="button"
              className="text-xs underline"
              onClick={() => setFeedback(null)}
            >
              Dismiss
            </button>
          </div>
        </Alert>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-subtle pb-2">
        {(
          [
            ["overview", "Overview"],
            ["daily-counts", "Daily Counts & Self-Test"],
            ["payments", "Cash Collection"],
            ["references", "Reference Ledger"],
            ["expenses", "Expenses"],
            ["daily-closing", "Daily Closing"],
          ] as Array<[AccountsTab, string]>
        ).map(([id, label]) => (
          <Button
            key={id}
            size="sm"
            variant={tab === id ? "primary" : "secondary"}
            onClick={() => setTab(id)}
          >
            {label}
          </Button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {tab === "overview" && (
        <div className="space-y-4">
          <Card title="Financial Overview Filter">
            <div className="flex flex-wrap items-end gap-3">
              <Select
                label="Range"
                value={overviewRange}
                onChange={(e) => setOverviewRange(e.target.value as typeof overviewRange)}
              >
                <option value="daily">Daily</option>
                <option value="monthly">Monthly</option>
                <option value="6m">Last 6 Months</option>
                <option value="all">All Time</option>
                <option value="custom">Custom Dates</option>
              </Select>
              {overviewRange === "daily" && (
                <Input
                  label="Date"
                  type="date"
                  value={overviewDate}
                  onChange={(e) => setOverviewDate(e.target.value)}
                />
              )}
              {overviewRange === "monthly" && (
                <Input
                  label="Month"
                  type="month"
                  value={overviewMonth}
                  onChange={(e) => setOverviewMonth(e.target.value)}
                />
              )}
              {overviewRange === "custom" && (
                <>
                  <Input
                    label="From"
                    type="date"
                    value={overviewFrom}
                    onChange={(e) => setOverviewFrom(e.target.value)}
                  />
                  <Input
                    label="To"
                    type="date"
                    value={overviewTo}
                    onChange={(e) => setOverviewTo(e.target.value)}
                  />
                </>
              )}
            </div>
          </Card>

          {overviewQuery.data && (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <Card>
                  <div className="text-xs text-muted">Medical Billings (Earned)</div>
                  <div className="mt-1 text-xl font-bold text-ink">
                    {fmtMoney(overviewQuery.data.totals.billings)}
                  </div>
                </Card>
                <Card>
                  <div className="text-xs text-muted">Cash Received (Actual)</div>
                  <div className="mt-1 text-xl font-bold text-success">
                    {fmtMoney(overviewQuery.data.totals.cashReceived)}
                  </div>
                  <div className="mt-1 text-[11px] text-muted">
                    Reception: {fmtMoney(overviewQuery.data.totals.cashFromReception)} · Ref:{" "}
                    {fmtMoney(overviewQuery.data.totals.cashFromReferences)}
                  </div>
                </Card>
                <Card>
                  <div className="text-xs text-muted">Paid Expenses</div>
                  <div className="mt-1 text-xl font-bold text-danger">
                    {fmtMoney(overviewQuery.data.totals.expensesPaid)}
                  </div>
                  <div className="mt-1 text-[11px] text-muted">
                    Unpaid: {fmtMoney(overviewQuery.data.totals.expensesUnpaid)}
                  </div>
                </Card>
                <Card>
                  <div className="text-xs text-muted">Net Cash Flow</div>
                  <div className="mt-1 text-xl font-bold text-ink">
                    {fmtMoney(overviewQuery.data.totals.netCashFlow)}
                  </div>
                </Card>
                <Card>
                  <div className="text-xs text-muted">Total Reference Due (Live)</div>
                  <div className="mt-1 text-xl font-bold text-warning">
                    {fmtMoney(overviewQuery.data.totals.totalReferenceOutstanding)}
                  </div>
                </Card>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card title="Medical Type Summary">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-subtle text-muted">
                        <tr>
                          <th className="py-2">Service / Medical Type</th>
                          <th className="py-2 text-right">Passengers</th>
                          <th className="py-2 text-right">Billings</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overviewQuery.data.medicalTypeSummary.map((row) => (
                          <tr key={row.label} className="border-b border-subtle/50">
                            <td className="py-2 font-medium text-ink">{row.label}</td>
                            <td className="py-2 text-right">{row.passengerCount}</td>
                            <td className="py-2 text-right font-medium">{fmtMoney(row.amount)}</td>
                          </tr>
                        ))}
                        {overviewQuery.data.medicalTypeSummary.length === 0 && (
                          <tr>
                            <td colSpan={3} className="py-4 text-center text-muted">
                              No billings in selected period.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </Card>

                <Card title="Expense Category Summary">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-subtle text-muted">
                        <tr>
                          <th className="py-2">Category</th>
                          <th className="py-2 text-right">Paid</th>
                          <th className="py-2 text-right">Unpaid</th>
                          <th className="py-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overviewQuery.data.expenseCategorySummary.map((row) => (
                          <tr key={row.category} className="border-b border-subtle/50">
                            <td className="py-2 font-medium text-ink">{row.category}</td>
                            <td className="py-2 text-right">{fmtMoney(row.paidAmount)}</td>
                            <td className="py-2 text-right">{fmtMoney(row.unpaidAmount)}</td>
                            <td className="py-2 text-right font-medium">
                              {fmtMoney(row.totalAmount)}
                            </td>
                          </tr>
                        ))}
                        {overviewQuery.data.expenseCategorySummary.length === 0 && (
                          <tr>
                            <td colSpan={4} className="py-4 text-center text-muted">
                              No expenses in selected period.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: DAILY COUNTS & SELF-TEST */}
      {tab === "daily-counts" && (
        <div className="space-y-4">
          {canManage && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card title="Evening Manual Daily Medical Count">
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    postDailyCountMut.mutate();
                  }}
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Input
                      label="Business Date"
                      type="date"
                      value={dcDate}
                      onChange={(e) => setDcDate(e.target.value)}
                      required
                    />
                    <Select
                      label="Medical Type"
                      value={dcMedicalTypeId}
                      onChange={(e) => setDcMedicalTypeId(e.target.value)}
                      required
                    >
                      <option value="">Select type...</option>
                      {medicalTypes
                        .filter((m) => m.isActive)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.code})
                          </option>
                        ))}
                    </Select>
                    <Input
                      label="Total Passengers"
                      type="number"
                      min={1}
                      value={dcTotalPassengers}
                      onChange={(e) => setDcTotalPassengers(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-2 rounded-md border border-subtle p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-ink">
                        Reference Distribution (Allocated: {allocSum} / {dcTotalPassengers || 0})
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          setDcAllocations((prev) => [
                            ...prev,
                            { referenceId: "", passengerCount: "1", notes: "" },
                          ])
                        }
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Line
                      </Button>
                    </div>
                    {dcAllocations.map((row, idx) => (
                      <div key={idx} className="grid grid-cols-12 items-end gap-2">
                        <div className="col-span-6">
                          <Select
                            label={idx === 0 ? "Reference / Walk-In" : undefined}
                            value={row.referenceId}
                            onChange={(e) =>
                              setDcAllocations((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, referenceId: e.target.value } : it
                                )
                              )
                            }
                          >
                            <option value="">Walk-In / Unassigned</option>
                            {references.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div className="col-span-3">
                          <Input
                            label={idx === 0 ? "Count" : undefined}
                            type="number"
                            min={1}
                            value={row.passengerCount}
                            onChange={(e) =>
                              setDcAllocations((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, passengerCount: e.target.value } : it
                                )
                              )
                            }
                            required
                          />
                        </div>
                        <div className="col-span-3 flex justify-end">
                          {dcAllocations.length > 1 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setDcAllocations((prev) => prev.filter((_, i) => i !== idx))
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5 text-danger" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <Input
                    label="Notes (Optional)"
                    value={dcNotes}
                    onChange={(e) => setDcNotes(e.target.value)}
                  />
                  <Button
                    type="submit"
                    disabled={
                      postDailyCountMut.isPending ||
                      !dcMedicalTypeId ||
                      allocSum !== Number(dcTotalPassengers)
                    }
                  >
                    Post Daily Count Batch
                  </Button>
                </form>
              </Card>

              <Card title="Other / Self-Test Variable Charge">
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    postOtherChargeMut.mutate();
                  }}
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Input
                      label="Business Date"
                      type="date"
                      value={ocDate}
                      onChange={(e) => setOcDate(e.target.value)}
                      required
                    />
                    <Select
                      label="Reference (Optional)"
                      value={ocRefId}
                      onChange={(e) => setOcRefId(e.target.value)}
                    >
                      <option value="">General / Walk-In</option>
                      {references.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Input
                      label="Service Type / Label"
                      value={ocServiceLabel}
                      onChange={(e) => setOcServiceLabel(e.target.value)}
                      placeholder="e.g. Self-Test ECG"
                      required
                    />
                    <Input
                      label="Quantity"
                      type="number"
                      min={1}
                      value={ocQty}
                      onChange={(e) => setOcQty(e.target.value)}
                      required
                    />
                    <Input
                      label="Unit Price"
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={ocUnitPrice}
                      onChange={(e) => setOcUnitPrice(e.target.value)}
                      required
                    />
                  </div>
                  <Input
                    label="Description"
                    value={ocDescription}
                    onChange={(e) => setOcDescription(e.target.value)}
                    required
                  />
                  <Input
                    label="Reason / Notes (Optional)"
                    value={ocReasonNotes}
                    onChange={(e) => setOcReasonNotes(e.target.value)}
                  />
                  <Button type="submit" disabled={postOtherChargeMut.isPending}>
                    Record Variable Charge
                  </Button>
                </form>
              </Card>
            </div>
          )}

          <Card
            title="Financial Charges Ledger"
            actions={
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={chargesFrom}
                  onChange={(e) => setChargesFrom(e.target.value)}
                  className="rounded border border-subtle bg-surface px-2 py-1 text-xs"
                />
                <span className="text-xs text-muted">to</span>
                <input
                  type="date"
                  value={chargesTo}
                  onChange={(e) => setChargesTo(e.target.value)}
                  className="rounded border border-subtle bg-surface px-2 py-1 text-xs"
                />
              </div>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-subtle text-muted">
                  <tr>
                    <th className="py-2">Charge No</th>
                    <th className="py-2">Date</th>
                    <th className="py-2">Source</th>
                    <th className="py-2">Reference</th>
                    <th className="py-2">Service</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Unit Price</th>
                    <th className="py-2 text-right">Total</th>
                    <th className="py-2">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(chargesQuery.data?.charges ?? []).map((ch) => (
                    <tr key={ch.id} className="border-b border-subtle/50">
                      <td className="py-2 font-mono">{ch.chargeNo}</td>
                      <td className="py-2">{ch.businessDate}</td>
                      <td className="py-2">
                        <Badge tone={ch.isReversal ? "danger" : "neutral"}>{ch.chargeSource}</Badge>
                      </td>
                      <td className="py-2">{ch.referenceName ?? "Walk-In"}</td>
                      <td className="py-2 font-medium text-ink">{ch.serviceLabel}</td>
                      <td className="py-2 text-right">{ch.quantity}</td>
                      <td className="py-2 text-right">{fmtMoney(ch.unitPrice)}</td>
                      <td className="py-2 text-right font-semibold">{fmtMoney(ch.lineTotal)}</td>
                      <td className="py-2">
                        {ch.isReversal ? (
                          <Badge tone="danger">Reverses {ch.reversesChargeNo}</Badge>
                        ) : ch.reversedByChargeNo ? (
                          <Badge tone="warning">Reversed ({ch.reversedByChargeNo})</Badge>
                        ) : (
                          <Badge tone="success">Active</Badge>
                        )}
                      </td>
                      <td className="py-2 text-right">
                        {canReverse && !ch.isReversal && !ch.reversedByChargeNo && (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              setReversalTarget({
                                kind: "charge",
                                id: ch.id,
                                label: `${ch.chargeNo} (${fmtMoney(ch.lineTotal)})`,
                              });
                              setReversalReason("");
                            }}
                          >
                            <RotateCcw className="h-3 w-3" /> Reverse
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 3: CASH COLLECTION */}
      {tab === "payments" && (
        <div className="space-y-4">
          {canManage && (
            <Card title="Record Cash Payment">
              <form
                className="grid grid-cols-1 gap-3 md:grid-cols-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  postPaymentMut.mutate();
                }}
              >
                <Input
                  label="Payment Date"
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  required
                />
                <Select
                  label="Collection Source"
                  value={paySource}
                  onChange={(e) =>
                    setPaySource(e.target.value as (typeof COLLECTION_SOURCES)[number])
                  }
                >
                  <option value="RECEPTION">Reception Cash</option>
                  <option value="DIRECT_REFERENCE">Direct Reference Payment</option>
                </Select>
                <Select
                  label={
                    paySource === "DIRECT_REFERENCE"
                      ? "Reference (Required)"
                      : "Reference (Optional)"
                  }
                  value={payRefId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setPayRefId(id);
                    const found = references.find((r) => r.id === id);
                    if (found && !payPayerName) setPayPayerName(found.name);
                  }}
                  required={paySource === "DIRECT_REFERENCE"}
                >
                  <option value="">Walk-In / Unassigned</option>
                  {references.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </Select>
                <Input
                  label="Payer Name"
                  value={payPayerName}
                  onChange={(e) => setPayPayerName(e.target.value)}
                  required
                />
                <Input
                  label="Cash Amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  required
                />
                <Input
                  label="Description / Notes"
                  value={payDesc}
                  onChange={(e) => setPayDesc(e.target.value)}
                />
                <div className="md:col-span-3">
                  <Button type="submit" disabled={postPaymentMut.isPending}>
                    Record Cash Payment
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <Card title="Cash Collection Ledger">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-subtle text-muted">
                  <tr>
                    <th className="py-2">Payment No</th>
                    <th className="py-2">Date</th>
                    <th className="py-2">Source</th>
                    <th className="py-2">Reference</th>
                    <th className="py-2">Payer</th>
                    <th className="py-2 text-right">Amount</th>
                    <th className="py-2">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(paymentsQuery.data?.payments ?? []).map((p) => (
                    <tr key={p.id} className="border-b border-subtle/50">
                      <td className="py-2 font-mono">{p.paymentNo}</td>
                      <td className="py-2">{p.paymentDate}</td>
                      <td className="py-2">
                        <Badge>{p.collectionSource}</Badge>
                      </td>
                      <td className="py-2">{p.referenceName ?? "Walk-In"}</td>
                      <td className="py-2 font-medium text-ink">{p.payerName}</td>
                      <td className="py-2 text-right font-semibold">{fmtMoney(p.amount)}</td>
                      <td className="py-2">
                        {p.isReversal ? (
                          <Badge tone="danger">Reverses {p.reversesPaymentNo}</Badge>
                        ) : p.reversedByPaymentNo ? (
                          <Badge tone="warning">Reversed ({p.reversedByPaymentNo})</Badge>
                        ) : (
                          <Badge tone="success">Active</Badge>
                        )}
                      </td>
                      <td className="py-2 text-right">
                        {canReverse && !p.isReversal && !p.reversedByPaymentNo && (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              setReversalTarget({
                                kind: "payment",
                                id: p.id,
                                label: `${p.paymentNo} (${fmtMoney(p.amount)})`,
                              });
                              setReversalReason("");
                            }}
                          >
                            <RotateCcw className="h-3 w-3" /> Reverse
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 4: REFERENCE LEDGER */}
      {tab === "references" && (
        <div className="space-y-4">
          <Card
            title="Reference Receivable Ledger"
            actions={
              <input
                type="text"
                placeholder="Search reference..."
                value={refSearch}
                onChange={(e) => setRefSearch(e.target.value)}
                className="rounded border border-subtle bg-surface px-3 py-1.5 text-xs"
              />
            }
          >
            {refLedgerQuery.data && (
              <div className="mb-4 grid grid-cols-2 gap-3 rounded-md bg-surface-alt p-3 text-xs sm:grid-cols-4">
                <div>
                  <span className="text-muted">Opening Balances:</span>{" "}
                  <strong>{fmtMoney(refLedgerQuery.data.totals.openingBalance)}</strong>
                </div>
                <div>
                  <span className="text-muted">Total Billings:</span>{" "}
                  <strong>{fmtMoney(refLedgerQuery.data.totals.totalBillings)}</strong>
                </div>
                <div>
                  <span className="text-muted">Total Payments:</span>{" "}
                  <strong className="text-success">
                    {fmtMoney(refLedgerQuery.data.totals.totalPayments)}
                  </strong>
                </div>
                <div>
                  <span className="text-muted">Current Outstanding Due:</span>{" "}
                  <strong className="text-warning">
                    {fmtMoney(refLedgerQuery.data.totals.currentDue)}
                  </strong>
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-subtle text-muted">
                  <tr>
                    <th className="py-2">Reference</th>
                    <th className="py-2">Office</th>
                    <th className="py-2 text-right">Opening</th>
                    <th className="py-2 text-right">Total Billings</th>
                    <th className="py-2 text-right">Total Payments</th>
                    <th className="py-2 text-right">Current Due</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(refLedgerQuery.data?.references ?? []).map((r) => (
                    <tr key={r.referenceId} className="border-b border-subtle/50">
                      <td className="py-2 font-medium text-ink">{r.name}</td>
                      <td className="py-2 text-muted">{r.officeName ?? "-"}</td>
                      <td className="py-2 text-right">{fmtMoney(r.openingBalance)}</td>
                      <td className="py-2 text-right">{fmtMoney(r.totalBillings)}</td>
                      <td className="py-2 text-right text-success">{fmtMoney(r.totalPayments)}</td>
                      <td className="py-2 text-right font-bold text-warning">
                        {fmtMoney(r.currentDue)}
                      </td>
                      <td className="py-2 text-right">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setSelectedRefHistoryId(r.referenceId)}
                        >
                          <Eye className="h-3.5 w-3.5" /> History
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

      {/* TAB 5: EXPENSES */}
      {tab === "expenses" && (
        <div className="space-y-4">
          {canManage && (
            <Card title="Record Expense">
              <form
                className="grid grid-cols-1 gap-3 md:grid-cols-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  postExpenseMut.mutate();
                }}
              >
                <Input
                  label="Effective Business Date"
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  required
                />
                <Input
                  label="Category"
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  placeholder="e.g. Lab Supplies, Utilities"
                  required
                />
                <Input
                  label="Amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  required
                />
                <Select
                  label="Payment Status"
                  value={expStatus}
                  onChange={(e) =>
                    setExpStatus(e.target.value as (typeof EXPENSE_PAYMENT_STATUSES)[number])
                  }
                >
                  <option value="PAID">PAID (Reduces Cash in Hand)</option>
                  <option value="UNPAID">UNPAID (Payable)</option>
                </Select>
                <Input
                  label="Description"
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  required
                />
                <Input
                  label="Notes"
                  value={expNotes}
                  onChange={(e) => setExpNotes(e.target.value)}
                />
                <div className="md:col-span-3">
                  <Button type="submit" disabled={postExpenseMut.isPending}>
                    Add Expense
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <Card title="Expenses Ledger">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-subtle text-muted">
                  <tr>
                    <th className="py-2">Expense No</th>
                    <th className="py-2">Effective Date</th>
                    <th className="py-2">Category</th>
                    <th className="py-2">Description</th>
                    <th className="py-2">Pay Status</th>
                    <th className="py-2 text-right">Amount</th>
                    <th className="py-2">Ledger State</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(expensesQuery.data?.expenses ?? []).map((exp) => (
                    <tr key={exp.id} className="border-b border-subtle/50">
                      <td className="py-2 font-mono">{exp.expenseNo}</td>
                      <td className="py-2">{exp.effectiveBusinessDate}</td>
                      <td className="py-2 font-medium text-ink">{exp.category}</td>
                      <td className="py-2">{exp.description}</td>
                      <td className="py-2">
                        <Badge tone={exp.paymentStatus === "PAID" ? "success" : "warning"}>
                          {exp.paymentStatus}
                        </Badge>
                      </td>
                      <td className="py-2 text-right font-semibold">{fmtMoney(exp.amount)}</td>
                      <td className="py-2">
                        {exp.isReversal ? (
                          <Badge tone="danger">Reverses {exp.reversesExpenseNo}</Badge>
                        ) : exp.reversedByExpenseNo ? (
                          <Badge tone="warning">Reversed ({exp.reversedByExpenseNo})</Badge>
                        ) : (
                          <Badge tone="success">Active</Badge>
                        )}
                      </td>
                      <td className="py-2 text-right space-x-1">
                        {canManage && !exp.isReversal && !exp.reversedByExpenseNo && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditDateExpense(exp);
                              setEditExpenseNewDate(exp.effectiveBusinessDate);
                              setEditExpenseReason("");
                            }}
                          >
                            <CalendarClock className="h-3 w-3" /> Edit Date
                          </Button>
                        )}
                        {canReverse && !exp.isReversal && !exp.reversedByExpenseNo && (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              setReversalTarget({
                                kind: "expense",
                                id: exp.id,
                                label: `${exp.expenseNo} (${fmtMoney(exp.amount)})`,
                              });
                              setReversalReason("");
                            }}
                          >
                            <RotateCcw className="h-3 w-3" /> Reverse
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 6: DAILY CLOSING */}
      {tab === "daily-closing" && (
        <div className="space-y-4">
          <Card
            title="Daily Closing & Cash Reconciliation"
            actions={
              <div className="flex items-center gap-3">
                <input
                  type="date"
                  value={closingDate}
                  onChange={(e) => setClosingDate(e.target.value)}
                  className="rounded border border-subtle bg-surface px-3 py-1.5 text-xs"
                />
                {closingQuery.data && (
                  <Badge
                    tone={
                      closingQuery.data.status === "CLOSED"
                        ? "success"
                        : closingQuery.data.status === "REVIEWED"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {closingQuery.data.status}
                  </Badge>
                )}
              </div>
            }
          >
            {closingQuery.data && (
              <div className="space-y-4">
                {closingQuery.data.isClosed && (
                  <Alert tone="info">
                    <div className="flex items-center justify-between gap-4">
                      <span>
                        Day {closingQuery.data.businessDate} is <strong>CLOSED</strong> (by{" "}
                        {closingQuery.data.closing?.closedByName ?? "Manager"}). Posting or reversing
                        transactions for this date is locked.
                      </span>
                      {canClose && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setReopenModalOpen(true);
                            setReopenReason("");
                          }}
                        >
                          <Unlock className="h-3.5 w-3.5" /> Reopen Closing
                        </Button>
                      )}
                    </div>
                  </Alert>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded border border-subtle p-3">
                    <div className="text-xs text-muted">Daily Medical Billings</div>
                    <div className="mt-1 text-lg font-bold">
                      {fmtMoney(closingQuery.data.liveMetrics.dailyBillings)}
                    </div>
                  </div>
                  <div className="rounded border border-subtle p-3">
                    <div className="text-xs text-muted">Total Cash Received</div>
                    <div className="mt-1 text-lg font-bold text-success">
                      {fmtMoney(closingQuery.data.liveMetrics.totalCashReceived)}
                    </div>
                    <div className="text-[11px] text-muted">
                      Reception: {fmtMoney(closingQuery.data.liveMetrics.cashFromReception)} ·
                      Ref: {fmtMoney(closingQuery.data.liveMetrics.cashFromReferences)}
                    </div>
                  </div>
                  <div className="rounded border border-subtle p-3">
                    <div className="text-xs text-muted">Paid Expenses</div>
                    <div className="mt-1 text-lg font-bold text-danger">
                      {fmtMoney(closingQuery.data.liveMetrics.totalExpenses)}
                    </div>
                  </div>
                  <div className="rounded border border-subtle p-3">
                    <div className="text-xs text-muted">Total Reference Due</div>
                    <div className="mt-1 text-lg font-bold text-warning">
                      {fmtMoney(closingQuery.data.liveMetrics.totalReferenceDue)}
                    </div>
                  </div>
                </div>

                {(() => {
                  const m = closingQuery.data.liveMetrics;
                  const opening = Number(closingOpeningCash || 0);
                  const other = Number(closingOtherMove || 0);
                  const expected =
                    opening + m.totalCashReceived - m.totalExpenses + other;
                  const actual = Number(closingActualCash || 0);
                  const diff = actual - expected;

                  return (
                    <div className="grid grid-cols-1 gap-3 rounded-md border border-subtle p-4 md:grid-cols-3">
                      <Input
                        label="Opening Cash"
                        type="number"
                        step="0.01"
                        disabled={closingQuery.data.isClosed || !canClose}
                        value={closingOpeningCash}
                        onChange={(e) => setClosingOpeningCash(e.target.value)}
                      />
                      <Input
                        label="Other Approved Cash Movement"
                        type="number"
                        step="0.01"
                        disabled={closingQuery.data.isClosed || !canClose}
                        value={closingOtherMove}
                        onChange={(e) => setClosingOtherMove(e.target.value)}
                      />
                      <Input
                        label="Actual Physical Cash in Hand"
                        type="number"
                        step="0.01"
                        disabled={closingQuery.data.isClosed || !canClose}
                        value={closingActualCash}
                        onChange={(e) => setClosingActualCash(e.target.value)}
                      />
                      <div className="rounded bg-surface-alt p-3">
                        <div className="text-xs text-muted">Expected Cash in Hand</div>
                        <div className="text-lg font-bold text-ink">{fmtMoney(expected)}</div>
                      </div>
                      <div className="rounded bg-surface-alt p-3">
                        <div className="text-xs text-muted">Cash Difference (Actual - Expected)</div>
                        <div
                          className={`text-lg font-bold ${
                            Math.abs(diff) < 0.005
                              ? "text-success"
                              : diff > 0
                                ? "text-warning"
                                : "text-danger"
                          }`}
                        >
                          {fmtMoney(diff)}
                        </div>
                      </div>
                      <Input
                        label="Closing Notes"
                        disabled={closingQuery.data.isClosed || !canClose}
                        value={closingNotes}
                        onChange={(e) => setClosingNotes(e.target.value)}
                      />

                      {canClose && !closingQuery.data.isClosed && (
                        <div className="flex flex-wrap gap-2 md:col-span-3 pt-2">
                          <Button
                            variant="secondary"
                            disabled={saveClosingMut.isPending}
                            onClick={() => saveClosingMut.mutate("DRAFT")}
                          >
                            Save Draft
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={saveClosingMut.isPending}
                            onClick={() => saveClosingMut.mutate("REVIEWED")}
                          >
                            Mark Reviewed
                          </Button>
                          <Button
                            disabled={saveClosingMut.isPending}
                            onClick={() => saveClosingMut.mutate("CLOSED")}
                          >
                            <Lock className="h-3.5 w-3.5" /> Close Day
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* REVERSAL MODAL */}
      <Modal
        open={Boolean(reversalTarget)}
        title={`Reverse ${reversalTarget?.kind ?? ""} — ${reversalTarget?.label ?? ""}`}
        onClose={() => setReversalTarget(null)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            reverseEntryMut.mutate();
          }}
        >
          <p className="text-xs text-muted">
            Original ledger entries are immutable. Submitting creates a linked contra reversal entry
            and writes an audit trail record.
          </p>
          <Input
            label="Mandatory Reversal Reason"
            value={reversalReason}
            onChange={(e) => setReversalReason(e.target.value)}
            minLength={3}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setReversalTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={reverseEntryMut.isPending}>
              Confirm Reversal
            </Button>
          </div>
        </form>
      </Modal>

      {/* EXPENSE EFFECTIVE DATE CORRECTION MODAL */}
      <Modal
        open={Boolean(editDateExpense)}
        title={`Correct Effective Date — ${editDateExpense?.expenseNo ?? ""}`}
        onClose={() => setEditDateExpense(null)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            correctExpenseDateMut.mutate();
          }}
        >
          <Input
            label="New Effective Business Date"
            type="date"
            value={editExpenseNewDate}
            onChange={(e) => setEditExpenseNewDate(e.target.value)}
            required
          />
          <Input
            label="Audit Reason"
            value={editExpenseReason}
            onChange={(e) => setEditExpenseReason(e.target.value)}
            minLength={3}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditDateExpense(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={correctExpenseDateMut.isPending}>
              Save Date Correction
            </Button>
          </div>
        </form>
      </Modal>

      {/* REOPEN DAILY CLOSING MODAL */}
      <Modal
        open={reopenModalOpen}
        title={`Reopen Closed Day — ${closingDate}`}
        onClose={() => setReopenModalOpen(false)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            reopenClosingMut.mutate();
          }}
        >
          <p className="text-xs text-muted">
            Reopening returns {closingDate} to DRAFT status and logs your reason in Audit Logs.
          </p>
          <Input
            label="Mandatory Reopen Reason (min 5 chars)"
            value={reopenReason}
            onChange={(e) => setReopenReason(e.target.value)}
            minLength={5}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setReopenModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={reopenClosingMut.isPending}>
              Confirm Reopen
            </Button>
          </div>
        </form>
      </Modal>

      {/* REFERENCE HISTORY MODAL */}
      <Modal
        open={Boolean(selectedRefHistoryId)}
        title={
          refHistoryQuery.data
            ? `Reference History — ${refHistoryQuery.data.reference.name}`
            : "Reference History"
        }
        onClose={() => setSelectedRefHistoryId(null)}
      >
        {refHistoryQuery.data ? (
          <div className="max-h-[70vh] space-y-4 overflow-y-auto text-xs">
            <div className="grid grid-cols-2 gap-2 rounded bg-surface-alt p-3">
              <div>
                Opening: <strong>{fmtMoney(refHistoryQuery.data.summary.openingBalance)}</strong>
              </div>
              <div>
                Billings: <strong>{fmtMoney(refHistoryQuery.data.summary.totalBillings)}</strong>
              </div>
              <div>
                Payments:{" "}
                <strong className="text-success">
                  {fmtMoney(refHistoryQuery.data.summary.totalPayments)}
                </strong>
              </div>
              <div>
                Current Due:{" "}
                <strong className="text-warning">
                  {fmtMoney(refHistoryQuery.data.summary.currentDue)}
                </strong>
              </div>
            </div>

            <div>
              <div className="mb-1 font-semibold text-ink">Medical Types Processed</div>
              <table className="w-full text-left">
                <thead className="border-b border-subtle text-muted">
                  <tr>
                    <th className="py-1">Type</th>
                    <th className="py-1 text-right">Passengers</th>
                    <th className="py-1 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {refHistoryQuery.data.medicalTypeSummary.map((m) => (
                    <tr key={m.label} className="border-b border-subtle/40">
                      <td className="py-1">{m.label}</td>
                      <td className="py-1 text-right">{m.passengerCount}</td>
                      <td className="py-1 text-right">{fmtMoney(m.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <div className="mb-1 font-semibold text-ink">Date-Wise Financial History</div>
              <table className="w-full text-left">
                <thead className="border-b border-subtle text-muted">
                  <tr>
                    <th className="py-1">Date</th>
                    <th className="py-1">Doc No</th>
                    <th className="py-1">Description</th>
                    <th className="py-1 text-right">Debit (+)</th>
                    <th className="py-1 text-right">Credit (-)</th>
                    <th className="py-1 text-right">Due Bal</th>
                  </tr>
                </thead>
                <tbody>
                  {refHistoryQuery.data.ledger.map((row) => (
                    <tr key={row.id} className="border-b border-subtle/40">
                      <td className="py-1">{row.date}</td>
                      <td className="py-1 font-mono">{row.docNo}</td>
                      <td className="py-1">{row.label}</td>
                      <td className="py-1 text-right">
                        {row.debit !== 0 ? fmtMoney(row.debit) : "-"}
                      </td>
                      <td className="py-1 text-right text-success">
                        {row.credit !== 0 ? fmtMoney(row.credit) : "-"}
                      </td>
                      <td className="py-1 text-right font-semibold">{fmtMoney(row.runningDue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="text-xs text-muted">Loading reference ledger...</div>
        )}
      </Modal>
    </div>
  );
}
