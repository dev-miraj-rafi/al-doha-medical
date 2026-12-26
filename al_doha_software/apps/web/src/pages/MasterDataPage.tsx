import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PERMISSIONS } from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Badge, Button, Card, Input, Modal } from "../components/ui/Primitives";

type Tab = "countries" | "agencies" | "references" | "medicalTypes";

export function MasterDataPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("countries");
  const [err, setErr] = useState<string | null>(null);

  const canManageMaster = hasPermission(PERMISSIONS.MASTER_MANAGE);
  const canManageRef = hasPermission(PERMISSIONS.REFERENCE_MANAGE);
  const canSeePrices = hasPermission(PERMISSIONS.MEDICAL_PRICE_VIEW);
  const canManagePrices = hasPermission(PERMISSIONS.MEDICAL_PRICE_MANAGE);

  const [countryName, setCountryName] = useState("");
  const [countryIso, setCountryIso] = useState("");
  const [countrySearch, setCountrySearch] = useState("");
  const [agencyName, setAgencyName] = useState("");
  const [agencyRl, setAgencyRl] = useState("");
  const [refName, setRefName] = useState("");
  const [refPhone, setRefPhone] = useState("");

  const [priceTarget, setPriceTarget] = useState<{ id: string; name: string } | null>(null);
  const [newUnitPrice, setNewUnitPrice] = useState("");
  const [newEffectiveFrom, setNewEffectiveFrom] = useState(
    new Date().toISOString().slice(0, 10)
  );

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
          phone: string | null;
          openingBalance?: string;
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
      setErr(null);
      setCountryName("");
      setCountryIso("");
      void qc.invalidateQueries({ queryKey: ["master", "countries"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  const addAgency = useMutation({
    mutationFn: () =>
      apiFetch("/api/master/agencies", {
        method: "POST",
        body: JSON.stringify({ name: agencyName, rlNumber: agencyRl || null }),
      }),
    onSuccess: () => {
      setErr(null);
      setAgencyName("");
      setAgencyRl("");
      void qc.invalidateQueries({ queryKey: ["master", "agencies"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  const addRef = useMutation({
    mutationFn: () =>
      apiFetch("/api/master/references", {
        method: "POST",
        body: JSON.stringify({ name: refName, phone: refPhone || null }),
      }),
    onSuccess: () => {
      setErr(null);
      setRefName("");
      setRefPhone("");
      void qc.invalidateQueries({ queryKey: ["master", "references"] });
    },
    onError: (e: Error) => setErr(e.message),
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
      setErr(null);
      setNewUnitPrice("");
      void qc.invalidateQueries({ queryKey: ["master", "medical-types"] });
      void qc.invalidateQueries({ queryKey: ["master", "prices", priceTarget?.id] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  const tabs: Array<{ id: Tab; label: string; show: boolean }> = [
    { id: "countries", label: "Countries", show: true },
    { id: "agencies", label: "Agencies", show: true },
    { id: "references", label: "References", show: true },
    { id: "medicalTypes", label: "Medical Types", show: true },
  ];

  function handleForm(cb: () => void) {
    return (e: FormEvent) => {
      e.preventDefault();
      cb();
    };
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-headline text-[24px] leading-8 tracking-tight text-ink">
          Master Data &amp; Configuration
        </h1>
        <p className="mt-0.5 text-[13px] text-muted">
          Manage destination countries, recruiting agencies, financial references, and medical
          service prices.
        </p>
      </div>

      {/* Unified 38px Tab Bar */}
      <div className="flex flex-wrap gap-2 border-b border-subtle pb-3">
        {tabs
          .filter((t) => t.show)
          .map((t) => (
            <Button
              key={t.id}
              variant={tab === t.id ? "primary" : "secondary"}
              onClick={() => {
                setErr(null);
                setTab(t.id);
              }}
            >
              {t.label}
            </Button>
          ))}
      </div>

      {err && <Alert tone="danger">{err}</Alert>}

      {tab === "countries" &&
        (() => {
          const allCountries = countriesQ.data?.items ?? [];
          const needle = countrySearch.trim().toLowerCase();
          const filteredCountries = needle
            ? allCountries.filter(
                (c) =>
                  c.name.toLowerCase().includes(needle) ||
                  (c.isoCode?.toLowerCase().includes(needle) ?? false)
              )
            : allCountries;

          return (
            <Card title={`Destination Countries (${allCountries.length} Countries)`}>
              {canManageMaster && (
                <form
                  onSubmit={handleForm(() => addCountry.mutate())}
                  className="mb-4 flex flex-wrap items-end gap-3"
                >
                  <div className="min-w-[220px] flex-1 sm:max-w-xs">
                    <Input
                      label="Country Name"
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
                  <Button type="submit">Add Country</Button>
                </form>
              )}
              <div className="mb-3.5 flex flex-wrap items-end justify-between gap-3">
                <div className="w-full max-w-sm">
                  <Input
                    label="Search Countries"
                    placeholder="Search by name or ISO code..."
                    value={countrySearch}
                    onChange={(e) => setCountrySearch(e.target.value)}
                  />
                </div>
                <Badge tone="neutral">
                  Showing {filteredCountries.length} of {allCountries.length}
                </Badge>
              </div>
              <div className="max-h-[55vh] divide-y divide-subtle/70 overflow-y-auto rounded-lg border border-subtle text-sm">
                {filteredCountries.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between px-4 py-2.5 hover:bg-surface-alt/50"
                  >
                    <span className="font-medium text-ink">
                      {c.name}{" "}
                      {c.isoCode && (
                        <span className="font-mono text-xs text-muted">({c.isoCode})</span>
                      )}
                    </span>
                    <Badge dot tone={c.isActive ? "success" : "danger"}>
                      {c.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                ))}
                {filteredCountries.length === 0 && (
                  <div className="py-8 text-center text-xs text-muted">
                    No matching countries found.
                  </div>
                )}
              </div>
            </Card>
          );
        })()}

      {tab === "agencies" && (
        <Card title="Agencies (Printed on Reports)">
          {canManageMaster && (
            <form
              onSubmit={handleForm(() => addAgency.mutate())}
              className="mb-4 flex flex-wrap items-end gap-3"
            >
              <div className="min-w-[220px] flex-1 sm:max-w-xs">
                <Input
                  label="Agency Name"
                  value={agencyName}
                  onChange={(e) => setAgencyName(e.target.value)}
                  required
                />
              </div>
              <div className="w-40">
                <Input
                  label="RL Number"
                  value={agencyRl}
                  onChange={(e) => setAgencyRl(e.target.value)}
                />
              </div>
              <Button type="submit">Add Agency</Button>
            </form>
          )}
          <div className="divide-y divide-subtle/70 rounded-lg border border-subtle text-sm">
            {(agenciesQ.data?.items ?? []).map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between px-4 py-2.5 hover:bg-surface-alt/50"
              >
                <span className="font-medium text-ink">
                  {a.name}{" "}
                  {a.rlNumber && (
                    <span className="font-mono text-xs text-muted">&middot; {a.rlNumber}</span>
                  )}
                </span>
                <Badge dot tone={a.isActive ? "success" : "danger"}>
                  {a.isActive ? "Active" : "Inactive"}
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === "references" && (
        <Card title="References (Separated from Agencies)">
          {canManageRef && (
            <form
              onSubmit={handleForm(() => addRef.mutate())}
              className="mb-4 flex flex-wrap items-end gap-3"
            >
              <div className="min-w-[220px] flex-1 sm:max-w-xs">
                <Input
                  label="Reference Name"
                  value={refName}
                  onChange={(e) => setRefName(e.target.value)}
                  required
                />
              </div>
              <div className="w-44">
                <Input
                  label="Phone"
                  value={refPhone}
                  onChange={(e) => setRefPhone(e.target.value)}
                />
              </div>
              <Button type="submit">Add Reference</Button>
            </form>
          )}
          <div className="divide-y divide-subtle/70 rounded-lg border border-subtle text-sm">
            {(refsQ.data?.items ?? []).map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between px-4 py-2.5 hover:bg-surface-alt/50"
              >
                <span className="font-medium text-ink">
                  {r.name}{" "}
                  {r.phone && (
                    <span className="font-mono text-xs text-muted">&middot; {r.phone}</span>
                  )}
                </span>
                <div className="flex items-center gap-2.5">
                  {r.openingBalance !== undefined && (
                    <span className="font-mono text-xs text-muted tabular-nums">
                      Opening: {r.openingBalance}
                    </span>
                  )}
                  <Badge dot tone={r.isActive ? "success" : "danger"}>
                    {r.isActive ? "Active" : "Inactive"}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === "medicalTypes" && (
        <Card title="Medical Types">
          <p className="mb-3.5 text-xs text-muted">
            System-defined medical types. Super Admin manages effective prices and status.
          </p>
          <div className="divide-y divide-subtle/70 rounded-lg border border-subtle text-sm">
            {(medTypesQ.data?.items ?? []).map((mt) => (
              <div
                key={mt.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-surface-alt/50"
              >
                <div>
                  <span className="font-medium text-ink">{mt.name}</span>{" "}
                  <span className="font-mono text-xs text-muted">({mt.code})</span>
                </div>
                <div className="flex items-center gap-3">
                  {canSeePrices && (
                    <>
                      <span className="font-mono text-sm font-semibold text-accent tabular-nums">
                        {mt.currentPrice ? `৳ ${mt.currentPrice}` : "—"}
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setPriceTarget({ id: mt.id, name: mt.name })}
                      >
                        Price History
                      </Button>
                    </>
                  )}
                  <Badge dot tone={mt.isActive ? "success" : "danger"}>
                    {mt.isActive ? "Active" : "Inactive"}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal
        open={Boolean(priceTarget)}
        title={`Effective Price History — ${priceTarget?.name ?? ""}`}
        onClose={() => setPriceTarget(null)}
      >
        <div className="space-y-4">
          {canManagePrices && (
            <form
              onSubmit={handleForm(() => addPrice.mutate())}
              className="flex flex-wrap items-end gap-2.5"
            >
              <div className="flex-1 min-w-[140px]">
                <Input
                  label="New Unit Price"
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 500"
                  value={newUnitPrice}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^0-9.]/g, "");
                    const parts = cleaned.split(".");
                    setNewUnitPrice(
                      parts.length <= 1
                        ? cleaned
                        : `${parts[0]}.${parts.slice(1).join("").slice(0, 2)}`
                    );
                  }}
                  required
                />
              </div>
              <div className="flex-1 min-w-[140px]">
                <Input
                  label="Effective From"
                  type="date"
                  value={newEffectiveFrom}
                  onChange={(e) => setNewEffectiveFrom(e.target.value)}
                  required
                />
              </div>
              <Button type="submit">Set New Price</Button>
            </form>
          )}
          <div className="divide-y divide-subtle/70 rounded-lg border border-subtle text-sm">
            {(priceHistoryQ.data?.items ?? []).map((p) => (
              <div key={p.id} className="flex items-center justify-between px-3.5 py-2.5">
                <span className="font-mono font-semibold text-ink tabular-nums">
                  ৳ {p.unitPrice}
                </span>
                <span className="font-mono text-xs text-muted tabular-nums">
                  {p.effectiveFrom} &rarr; {p.effectiveTo ?? "Current"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}
