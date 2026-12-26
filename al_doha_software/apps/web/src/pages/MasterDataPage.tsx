import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Globe2,
  History,
  Pencil,
  Plus,
  Search,
  Stethoscope,
  Tag,
  UserCheck,
} from "lucide-react";
import { PERMISSIONS } from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Badge, Button, Card, Input, Modal } from "../components/ui/Primitives";

type Tab = "countries" | "agencies" | "references" | "medicalTypes";

function todayDhakaIso(): string {
  return new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function sanitizeMoneyInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const parts = cleaned.split(".");
  return parts.length <= 1 ? cleaned : `${parts[0]}.${parts.slice(1).join("").slice(0, 2)}`;
}

function fmtPrice(val: string | number | null | undefined): string {
  if (val === null || val === undefined || val === "") return "—";
  const num = Number(val);
  if (!Number.isFinite(num)) return "—";
  return `৳ ${num.toLocaleString("en-BD", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function MasterDataPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("medicalTypes");
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; message: string } | null>(
    null
  );

  const canManageMaster = hasPermission(PERMISSIONS.MASTER_MANAGE);
  const canManageRef = hasPermission(PERMISSIONS.REFERENCE_MANAGE);
  const canSeePrices = hasPermission(PERMISSIONS.MEDICAL_PRICE_VIEW);
  const canManagePrices = hasPermission(PERMISSIONS.MEDICAL_PRICE_MANAGE);

  // Add forms
  const [countryName, setCountryName] = useState("");
  const [countryIso, setCountryIso] = useState("");
  const [countrySearch, setCountrySearch] = useState("");
  const [agencyName, setAgencyName] = useState("");
  const [refName, setRefName] = useState("");
  const [mtName, setMtName] = useState("");
  const [mtPrice, setMtPrice] = useState("");

  // Rename modals
  const [renameAgency, setRenameAgency] = useState<{ id: string; name: string } | null>(null);
  const [renameRef, setRenameRef] = useState<{ id: string; name: string } | null>(null);
  const [renameMt, setRenameMt] = useState<{ id: string; name: string } | null>(null);

  // Price update & history modal
  const [priceTarget, setPriceTarget] = useState<{
    id: string;
    name: string;
    currentPrice?: string | null;
  } | null>(null);
  const [newUnitPrice, setNewUnitPrice] = useState("");
  const [newEffectiveFrom, setNewEffectiveFrom] = useState(todayDhakaIso());

  const countriesQ = useQuery({
    queryKey: ["master", "countries"],
    queryFn: () =>
      apiFetch<{
        items: Array<{ id: string; name: string; isoCode: string | null; isActive: boolean }>;
      }>("/api/master/countries"),
  });

  const agenciesQ = useQuery({
    queryKey: ["master", "agencies"],
    queryFn: () =>
      apiFetch<{
        items: Array<{ id: string; name: string; rlNumber: string | null; isActive: boolean }>;
      }>("/api/master/agencies"),
  });

  const refsQ = useQuery({
    queryKey: ["master", "references"],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          name: string;
          isActive: boolean;
        }>;
      }>("/api/master/references"),
  });

  const medTypesQ = useQuery({
    queryKey: ["master", "medical-types"],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          code: string;
          name: string;
          currentPrice?: string | null;
          effectiveFrom?: string | null;
          isActive: boolean;
        }>;
      }>("/api/master/medical-types"),
  });

  const priceHistoryQ = useQuery({
    queryKey: ["master", "prices", priceTarget?.id],
    enabled: Boolean(priceTarget && canSeePrices),
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          unitPrice: string;
          effectiveFrom: string;
          effectiveTo: string | null;
          createdBy?: string | null;
        }>;
      }>(`/api/master/medical-types/${priceTarget!.id}/prices`),
  });

  const addCountry = useMutation({
    mutationFn: () =>
      apiFetch("/api/master/countries", {
        method: "POST",
        body: JSON.stringify({ name: countryName, isoCode: countryIso || null }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: `Country "${countryName}" added.` });
      setCountryName("");
      setCountryIso("");
      void qc.invalidateQueries({ queryKey: ["master", "countries"] });
    },
    onError: (e: Error) => setFeedback({ tone: "danger", message: e.message }),
  });

  const toggleCountry = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiFetch(`/api/master/countries/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["master", "countries"] }),
    onError: (e: Error) => setFeedback({ tone: "danger", message: e.message }),
  });

  const addAgency = useMutation({
    mutationFn: () =>
      apiFetch("/api/master/agencies", {
        method: "POST",
        body: JSON.stringify({ name: agencyName.trim() }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: `Agency "${agencyName.trim()}" added.` });
      setAgencyName("");
      void qc.invalidateQueries({ queryKey: ["master", "agencies"] });
    },
    onError: (e: Error) => setFeedback({ tone: "danger", message: e.message }),
  });

  const updateAgency = useMutation({
    mutationFn: (payload: { id: string; name?: string; isActive?: boolean }) =>
      apiFetch(`/api/master/agencies/${payload.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...(payload.name !== undefined ? { name: payload.name.trim() } : {}),
          ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
        }),
      }),
    onSuccess: () => {
      setRenameAgency(null);
      setFeedback({ tone: "success", message: "Agency updated." });
      void qc.invalidateQueries({ queryKey: ["master", "agencies"] });
    },
    onError: (e: Error) => setFeedback({ tone: "danger", message: e.message }),
  });

  const addRef = useMutation({
    mutationFn: () =>
      apiFetch("/api/master/references", {
        method: "POST",
        body: JSON.stringify({ name: refName.trim() }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: `Reference "${refName.trim()}" added.` });
      setRefName("");
      void qc.invalidateQueries({ queryKey: ["master", "references"] });
    },
    onError: (e: Error) => setFeedback({ tone: "danger", message: e.message }),
  });

  const updateRef = useMutation({
    mutationFn: (payload: { id: string; name?: string; isActive?: boolean }) =>
      apiFetch(`/api/master/references/${payload.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...(payload.name !== undefined ? { name: payload.name.trim() } : {}),
          ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
        }),
      }),
    onSuccess: () => {
      setRenameRef(null);
      setFeedback({ tone: "success", message: "Reference updated." });
      void qc.invalidateQueries({ queryKey: ["master", "references"] });
    },
    onError: (e: Error) => setFeedback({ tone: "danger", message: e.message }),
  });

  const addMedicalType = useMutation({
    mutationFn: () => {
      const parsedPrice = mtPrice.trim() ? Number(mtPrice.trim()) : undefined;
      return apiFetch("/api/master/medical-types", {
        method: "POST",
        body: JSON.stringify({
          name: mtName.trim(),
          ...(parsedPrice !== undefined && Number.isFinite(parsedPrice)
            ? { initialPrice: parsedPrice, effectiveFrom: todayDhakaIso() }
            : {}),
        }),
      });
    },
    onSuccess: () => {
      setFeedback({ tone: "success", message: `Medical type "${mtName.trim()}" added.` });
      setMtName("");
      setMtPrice("");
      void qc.invalidateQueries({ queryKey: ["master", "medical-types"] });
    },
    onError: (e: Error) => setFeedback({ tone: "danger", message: e.message }),
  });

  const updateMedicalType = useMutation({
    mutationFn: (payload: { id: string; name?: string; isActive?: boolean }) =>
      apiFetch(`/api/master/medical-types/${payload.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...(payload.name !== undefined ? { name: payload.name.trim() } : {}),
          ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
        }),
      }),
    onSuccess: () => {
      setRenameMt(null);
      setFeedback({ tone: "success", message: "Medical type updated." });
      void qc.invalidateQueries({ queryKey: ["master", "medical-types"] });
    },
    onError: (e: Error) => setFeedback({ tone: "danger", message: e.message }),
  });

  const addPrice = useMutation({
    mutationFn: () =>
      apiFetch(`/api/master/medical-types/${priceTarget!.id}/prices`, {
        method: "POST",
        body: JSON.stringify({
          unitPrice: Number(newUnitPrice),
          effectiveFrom: newEffectiveFrom,
        }),
      }),
    onSuccess: () => {
      setFeedback({
        tone: "success",
        message: `Price updated for ${priceTarget?.name ?? "Medical Type"} to ${fmtPrice(newUnitPrice)}.`,
      });
      setPriceTarget((prev) => (prev ? { ...prev, currentPrice: newUnitPrice } : null));
      setNewUnitPrice("");
      void qc.invalidateQueries({ queryKey: ["master", "medical-types"] });
      void qc.invalidateQueries({ queryKey: ["master", "prices", priceTarget?.id] });
    },
    onError: (e: Error) => setFeedback({ tone: "danger", message: e.message }),
  });

  const allCountries = countriesQ.data?.items ?? [];
  const allAgencies = agenciesQ.data?.items ?? [];
  const allRefs = refsQ.data?.items ?? [];
  const allMedTypes = medTypesQ.data?.items ?? [];

  const tabs: Array<{ id: Tab; label: string; count: number; icon: typeof Stethoscope }> = [
    { id: "medicalTypes", label: "Medical Types & Prices", count: allMedTypes.length, icon: Stethoscope },
    { id: "references", label: "References", count: allRefs.length, icon: UserCheck },
    { id: "agencies", label: "Agencies", count: allAgencies.length, icon: Building2 },
    { id: "countries", label: "Countries", count: allCountries.length, icon: Globe2 },
  ];

  function handleForm(cb: () => void) {
    return (e: FormEvent) => {
      e.preventDefault();
      cb();
    };
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-headline text-[24px] leading-8 tracking-tight text-slate-100">
          Master Data &amp; Prices
        </h1>
        <p className="mt-1 text-[13px] text-slate-400">
          Add medical types, update unit prices, and maintain clean reference, agency, and country
          lists.
        </p>
      </div>

      {/* Segmented Navigation Tabs */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setFeedback(null);
                setTab(t.id);
              }}
              className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left transition-all duration-150 active:scale-[0.98] ${
                active
                  ? "border-cyan-500/45 bg-gradient-to-br from-cyan-500/18 to-slate-900 text-cyan-200 shadow-[0_0_20px_rgba(6,182,212,0.12)]"
                  : "border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:bg-slate-900 hover:text-slate-200"
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    active ? "bg-cyan-500/20 text-cyan-300" : "bg-slate-800/90 text-slate-400"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="truncate text-xs font-semibold sm:text-sm">{t.label}</span>
              </div>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                  active ? "bg-cyan-500/25 text-cyan-200" : "bg-slate-800 text-slate-400"
                }`}
              >
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <Alert tone={feedback.tone}>
          <div className="flex items-center justify-between gap-4">
            <span>{feedback.message}</span>
            <button
              type="button"
              className="text-xs font-semibold underline"
              onClick={() => setFeedback(null)}
            >
              Dismiss
            </button>
          </div>
        </Alert>
      )}

      {/* ==================== MEDICAL TYPES & PRICES ==================== */}
      {tab === "medicalTypes" && (
        <div className="space-y-5">
          {canManageMaster && (
            <Card title="Add Medical Type">
              <form
                onSubmit={handleForm(() => addMedicalType.mutate())}
                className="flex flex-wrap items-end gap-3.5"
              >
                <div className="min-w-[240px] flex-1">
                  <Input
                    label="Medical Type Name *"
                    value={mtName}
                    onChange={(e) => setMtName(e.target.value)}
                    required
                  />
                </div>
                <div className="w-full sm:w-48">
                  <Input
                    label="Initial Price (৳) *"
                    type="text"
                    inputMode="decimal"
                    value={mtPrice}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => setMtPrice(sanitizeMoneyInput(e.target.value))}
                    required
                  />
                </div>
                <Button type="submit" disabled={addMedicalType.isPending}>
                  <Plus className="h-4 w-4" />
                  {addMedicalType.isPending ? "Adding..." : "Add Medical Type"}
                </Button>
              </form>
            </Card>
          )}

          <Card
            title="Medical Types & Unit Prices"
            actions={<Badge tone="info">{allMedTypes.length} Types</Badge>}
            noPadding
          >
            <div className="divide-y divide-subtle/70">
              {allMedTypes.map((mt) => (
                <div
                  key={mt.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-surface-alt/50"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-[15px] font-semibold text-slate-100">{mt.name}</span>
                      <Badge dot tone={mt.isActive ? "success" : "danger"}>
                        {mt.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-400">
                      <span>{mt.code}</span>
                      {mt.effectiveFrom && (
                        <>
                          <span>&middot;</span>
                          <span>Effective from {mt.effectiveFrom}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {canSeePrices && (
                      <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-1.5 text-right">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300/80">
                          Current Price
                        </div>
                        <div className="font-mono text-base font-bold text-cyan-200 tabular-nums">
                          {fmtPrice(mt.currentPrice)}
                        </div>
                      </div>
                    )}

                    {canSeePrices && (
                      <Button
                        size="sm"
                        onClick={() => {
                          setPriceTarget({
                            id: mt.id,
                            name: mt.name,
                            currentPrice: mt.currentPrice,
                          });
                          setNewUnitPrice(
                            mt.currentPrice ? String(Number(mt.currentPrice)) : ""
                          );
                          setNewEffectiveFrom(todayDhakaIso());
                        }}
                      >
                        <Tag className="h-3.5 w-3.5" /> Change Price
                      </Button>
                    )}

                    {canManageMaster && (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`Rename ${mt.name}`}
                          onClick={() => setRenameMt({ id: mt.id, name: mt.name })}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            updateMedicalType.mutate({ id: mt.id, isActive: !mt.isActive })
                          }
                        >
                          {mt.isActive ? "Deactivate" : "Activate"}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
              {allMedTypes.length === 0 && (
                <div className="px-5 py-10 text-center text-xs text-muted">
                  No medical types configured yet.
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* ==================== REFERENCES (NAME ONLY) ==================== */}
      {tab === "references" && (
        <div className="space-y-5">
          {canManageRef && (
            <Card title="Add Reference">
              <form
                onSubmit={handleForm(() => addRef.mutate())}
                className="flex flex-wrap items-end gap-3.5"
              >
                <div className="min-w-[240px] flex-1 sm:max-w-md">
                  <Input
                    label="Reference Name *"
                    value={refName}
                    onChange={(e) => setRefName(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" disabled={addRef.isPending}>
                  <Plus className="h-4 w-4" />
                  {addRef.isPending ? "Adding..." : "Add Reference"}
                </Button>
              </form>
            </Card>
          )}

          <Card
            title="References"
            actions={<Badge tone="neutral">{allRefs.length} References</Badge>}
            noPadding
          >
            <div className="divide-y divide-subtle/70 text-sm">
              {allRefs.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-surface-alt/50"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-semibold text-slate-100">{r.name}</span>
                    <Badge dot tone={r.isActive ? "success" : "danger"}>
                      {r.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                  {canManageRef && (
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-label={`Rename ${r.name}`}
                        onClick={() => setRenameRef({ id: r.id, name: r.name })}
                      >
                        <Pencil className="h-3.5 w-3.5" /> Rename
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => updateRef.mutate({ id: r.id, isActive: !r.isActive })}
                      >
                        {r.isActive ? "Disable" : "Enable"}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
              {allRefs.length === 0 && (
                <div className="px-5 py-10 text-center text-xs text-muted">
                  No references added yet.
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* ==================== AGENCIES (NAME ONLY) ==================== */}
      {tab === "agencies" && (
        <div className="space-y-5">
          {canManageMaster && (
            <Card title="Add Agency">
              <form
                onSubmit={handleForm(() => addAgency.mutate())}
                className="flex flex-wrap items-end gap-3.5"
              >
                <div className="min-w-[240px] flex-1 sm:max-w-md">
                  <Input
                    label="Agency Name *"
                    value={agencyName}
                    onChange={(e) => setAgencyName(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" disabled={addAgency.isPending}>
                  <Plus className="h-4 w-4" />
                  {addAgency.isPending ? "Adding..." : "Add Agency"}
                </Button>
              </form>
            </Card>
          )}

          <Card
            title="Agencies (Printed on Reports)"
            actions={<Badge tone="neutral">{allAgencies.length} Agencies</Badge>}
            noPadding
          >
            <div className="divide-y divide-subtle/70 text-sm">
              {allAgencies.map((a) => (
                <div
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-surface-alt/50"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-semibold text-slate-100">{a.name}</span>
                    <Badge dot tone={a.isActive ? "success" : "danger"}>
                      {a.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                  {canManageMaster && (
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-label={`Rename ${a.name}`}
                        onClick={() => setRenameAgency({ id: a.id, name: a.name })}
                      >
                        <Pencil className="h-3.5 w-3.5" /> Rename
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => updateAgency.mutate({ id: a.id, isActive: !a.isActive })}
                      >
                        {a.isActive ? "Disable" : "Enable"}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
              {allAgencies.length === 0 && (
                <div className="px-5 py-10 text-center text-xs text-muted">
                  No agencies added yet.
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* ==================== COUNTRIES ==================== */}
      {tab === "countries" &&
        (() => {
          const needle = countrySearch.trim().toLowerCase();
          const filteredCountries = needle
            ? allCountries.filter(
                (c) =>
                  c.name.toLowerCase().includes(needle) ||
                  (c.isoCode?.toLowerCase().includes(needle) ?? false)
              )
            : allCountries;

          return (
            <div className="space-y-5">
              {canManageMaster && (
                <Card title="Add Destination Country">
                  <form
                    onSubmit={handleForm(() => addCountry.mutate())}
                    className="flex flex-wrap items-end gap-3.5"
                  >
                    <div className="min-w-[220px] flex-1 sm:max-w-xs">
                      <Input
                        label="Country Name *"
                        value={countryName}
                        onChange={(e) => setCountryName(e.target.value)}
                        required
                      />
                    </div>
                    <div className="w-32">
                      <Input
                        label="ISO Code"
                        value={countryIso}
                        onChange={(e) => setCountryIso(e.target.value)}
                      />
                    </div>
                    <Button type="submit" disabled={addCountry.isPending}>
                      <Plus className="h-4 w-4" /> Add Country
                    </Button>
                  </form>
                </Card>
              )}

              <Card
                title={`Destination Countries (${allCountries.length})`}
                actions={
                  <Badge tone="neutral">
                    Showing {filteredCountries.length} of {allCountries.length}
                  </Badge>
                }
              >
                <div className="relative mb-4 max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={countrySearch}
                    onChange={(e) => setCountrySearch(e.target.value)}
                    placeholder="Search country or ISO code..."
                    className="h-[38px] w-full rounded-lg border border-subtle bg-surface-alt pl-9 pr-3 text-sm text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                  />
                </div>
                <div className="max-h-[55vh] divide-y divide-subtle/70 overflow-y-auto rounded-xl border border-subtle text-sm">
                  {filteredCountries.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-surface-alt/50"
                    >
                      <span className="font-medium text-ink">
                        {c.name}{" "}
                        {c.isoCode && (
                          <span className="font-mono text-xs text-muted">({c.isoCode})</span>
                        )}
                      </span>
                      <div className="flex items-center gap-2">
                        <Badge dot tone={c.isActive ? "success" : "danger"}>
                          {c.isActive ? "Active" : "Inactive"}
                        </Badge>
                        {canManageMaster && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              toggleCountry.mutate({ id: c.id, isActive: !c.isActive })
                            }
                          >
                            {c.isActive ? "Disable" : "Enable"}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                  {filteredCountries.length === 0 && (
                    <div className="py-8 text-center text-xs text-muted">
                      No matching countries found.
                    </div>
                  )}
                </div>
              </Card>
            </div>
          );
        })()}

      {/* ==================== CHANGE PRICE & HISTORY MODAL ==================== */}
      <Modal
        open={Boolean(priceTarget)}
        title={`Change Price — ${priceTarget?.name ?? ""}`}
        onClose={() => setPriceTarget(null)}
      >
        <div className="space-y-4">
          {canManagePrices && (
            <form
              onSubmit={handleForm(() => addPrice.mutate())}
              className="space-y-3.5 rounded-xl border border-slate-700/80 bg-slate-900/80 p-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="New Unit Price (৳) *"
                  type="text"
                  inputMode="decimal"
                  value={newUnitPrice}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) => setNewUnitPrice(sanitizeMoneyInput(e.target.value))}
                  required
                />
                <Input
                  label="Effective From *"
                  type="date"
                  value={newEffectiveFrom}
                  onChange={(e) => setNewEffectiveFrom(e.target.value)}
                  required
                />
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-400">
                  Historical bills keep their original unit price.
                </span>
                <Button type="submit" disabled={addPrice.isPending}>
                  {addPrice.isPending ? "Saving..." : "Update Price"}
                </Button>
              </div>
            </form>
          )}

          <div>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <History className="h-3.5 w-3.5 text-cyan-400" />
              <span>Effective Price History</span>
            </div>
            <div className="max-h-56 divide-y divide-subtle/70 overflow-y-auto rounded-xl border border-subtle text-sm">
              {(priceHistoryQ.data?.items ?? []).map((p, idx) => (
                <div key={p.id} className="flex items-center justify-between px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-cyan-200 tabular-nums">
                      {fmtPrice(p.unitPrice)}
                    </span>
                    {idx === 0 && !p.effectiveTo && <Badge tone="success">Current</Badge>}
                  </div>
                  <span className="font-mono text-xs text-muted tabular-nums">
                    {p.effectiveFrom} &rarr; {p.effectiveTo ?? "Present"}
                  </span>
                </div>
              ))}
              {(priceHistoryQ.data?.items ?? []).length === 0 && (
                <div className="px-3.5 py-6 text-center text-xs text-muted">
                  No price entries recorded yet.
                </div>
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* Rename Modals */}
      <Modal
        open={Boolean(renameMt)}
        title="Rename Medical Type"
        onClose={() => setRenameMt(null)}
      >
        {renameMt && (
          <form
            onSubmit={handleForm(() =>
              updateMedicalType.mutate({ id: renameMt.id, name: renameMt.name })
            )}
            className="space-y-4"
          >
            <Input
              label="Medical Type Name *"
              value={renameMt.name}
              onChange={(e) => setRenameMt({ ...renameMt, name: e.target.value })}
              required
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setRenameMt(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateMedicalType.isPending}>
                Save Name
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(renameRef)}
        title="Rename Reference"
        onClose={() => setRenameRef(null)}
      >
        {renameRef && (
          <form
            onSubmit={handleForm(() =>
              updateRef.mutate({ id: renameRef.id, name: renameRef.name })
            )}
            className="space-y-4"
          >
            <Input
              label="Reference Name *"
              value={renameRef.name}
              onChange={(e) => setRenameRef({ ...renameRef, name: e.target.value })}
              required
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setRenameRef(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateRef.isPending}>
                Save Name
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(renameAgency)}
        title="Rename Agency"
        onClose={() => setRenameAgency(null)}
      >
        {renameAgency && (
          <form
            onSubmit={handleForm(() =>
              updateAgency.mutate({ id: renameAgency.id, name: renameAgency.name })
            )}
            className="space-y-4"
          >
            <Input
              label="Agency Name *"
              value={renameAgency.name}
              onChange={(e) => setRenameAgency({ ...renameAgency, name: e.target.value })}
              required
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setRenameAgency(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateAgency.isPending}>
                Save Name
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
