import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PERMISSIONS } from "@aldoha/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/authContext";
import { Alert, Badge, Button, Card, Input, Modal } from "../components/ui/Primitives";

type Tab = "countries" | "agencies" | "references" | "medicalTypes" | "settings";

export function MasterDataPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("countries");
  const [err, setErr] = useState<string | null>(null);

  const canManageMaster = hasPermission(PERMISSIONS.MASTER_MANAGE);
  const canManageRef = hasPermission(PERMISSIONS.REFERENCE_MANAGE);
  const canSeePrices = hasPermission(PERMISSIONS.MEDICAL_PRICE_VIEW);
  const canManagePrices = hasPermission(PERMISSIONS.MEDICAL_PRICE_MANAGE);
  const canManageSettings = hasPermission(PERMISSIONS.SETTINGS_MANAGE);

  const [countryName, setCountryName] = useState("");
  const [countryIso, setCountryIso] = useState("");
  const [agencyName, setAgencyName] = useState("");
  const [agencyRl, setAgencyRl] = useState("");
  const [refName, setRefName] = useState("");
  const [refPhone, setRefPhone] = useState("");
  const [mtCode, setMtCode] = useState("");
  const [mtName, setMtName] = useState("");
  const [mtPrice, setMtPrice] = useState("");

  const [priceTarget, setPriceTarget] = useState<{ id: string; name: string } | null>(null);
  const [newUnitPrice, setNewUnitPrice] = useState("");
  const [newEffectiveFrom, setNewEffectiveFrom] = useState(
    new Date().toISOString().slice(0, 10)
  );

  const [verifyUrl, setVerifyUrl] = useState("");

  const countriesQ = useQuery({
    queryKey: ["master", "countries"],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; name: string; isoCode: string | null; isActive: boolean }> }>(
        "/api/master/countries"
      ),
  });

  const agenciesQ = useQuery({
    queryKey: ["master", "agencies"],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; name: string; rlNumber: string | null; isActive: boolean }> }>(
        "/api/master/agencies"
      ),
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

  const settingsQ = useQuery({
    queryKey: ["settings"],
    enabled: canManageSettings,
    queryFn: () =>
      apiFetch<{ items: Array<{ key: string; valueJson: Record<string, string> }> }>(
        "/api/settings"
      ),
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

  const addMedType = useMutation({
    mutationFn: () =>
      apiFetch("/api/master/medical-types", {
        method: "POST",
        body: JSON.stringify({
          code: mtCode,
          name: mtName,
          initialPrice: mtPrice ? Number(mtPrice) : undefined,
        }),
      }),
    onSuccess: () => {
      setErr(null);
      setMtCode("");
      setMtName("");
      setMtPrice("");
      void qc.invalidateQueries({ queryKey: ["master", "medical-types"] });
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

  const saveVerifyUrl = useMutation({
    mutationFn: () =>
      apiFetch("/api/settings/public_verify_base_url", {
        method: "PATCH",
        body: JSON.stringify({ valueJson: { url: verifyUrl } }),
      }),
    onSuccess: () => {
      setErr(null);
      setVerifyUrl("");
      void qc.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  const tabs: Array<{ id: Tab; label: string; show: boolean }> = [
    { id: "countries", label: "Countries", show: true },
    { id: "agencies", label: "Agencies", show: true },
    { id: "references", label: "References", show: true },
    { id: "medicalTypes", label: "Medical Types", show: true },
    { id: "settings", label: "System Settings", show: canManageSettings },
  ];

  function handleForm(cb: () => void) {
    return (e: FormEvent) => {
      e.preventDefault();
      cb();
    };
  }

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-bold text-ink">Master Data &amp; Configuration</h1>

      <div className="flex flex-wrap gap-2 border-b border-subtle pb-2">
        {tabs
          .filter((t) => t.show)
          .map((t) => (
            <Button
              key={t.id}
              size="sm"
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

      {tab === "countries" && (
        <Card title="Destination Countries">
          {canManageMaster && (
            <form
              onSubmit={handleForm(() => addCountry.mutate())}
              className="mb-4 flex flex-wrap items-end gap-2"
            >
              <Input
                label="Country Name"
                value={countryName}
                onChange={(e) => setCountryName(e.target.value)}
                required
              />
              <Input
                label="ISO Code"
                value={countryIso}
                onChange={(e) => setCountryIso(e.target.value)}
              />
              <Button type="submit">Add Country</Button>
            </form>
          )}
          <div className="divide-y divide-subtle text-sm">
            {(countriesQ.data?.items ?? []).map((c) => (
              <div key={c.id} className="flex items-center justify-between py-2">
                <span>
                  {c.name} {c.isoCode ? `(${c.isoCode})` : ""}
                </span>
                <Badge tone={c.isActive ? "success" : "danger"}>
                  {c.isActive ? "Active" : "Inactive"}
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === "agencies" && (
        <Card title="Agencies (Printed on Reports)">
          {canManageMaster && (
            <form
              onSubmit={handleForm(() => addAgency.mutate())}
              className="mb-4 flex flex-wrap items-end gap-2"
            >
              <Input
                label="Agency Name"
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
                required
              />
              <Input
                label="RL Number"
                value={agencyRl}
                onChange={(e) => setAgencyRl(e.target.value)}
              />
              <Button type="submit">Add Agency</Button>
            </form>
          )}
          <div className="divide-y divide-subtle text-sm">
            {(agenciesQ.data?.items ?? []).map((a) => (
              <div key={a.id} className="flex items-center justify-between py-2">
                <span>
                  {a.name} {a.rlNumber ? `· ${a.rlNumber}` : ""}
                </span>
                <Badge tone={a.isActive ? "success" : "danger"}>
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
              className="mb-4 flex flex-wrap items-end gap-2"
            >
              <Input
                label="Reference Name"
                value={refName}
                onChange={(e) => setRefName(e.target.value)}
                required
              />
              <Input
                label="Phone"
                value={refPhone}
                onChange={(e) => setRefPhone(e.target.value)}
              />
              <Button type="submit">Add Reference</Button>
            </form>
          )}
          <div className="divide-y divide-subtle text-sm">
            {(refsQ.data?.items ?? []).map((r) => (
              <div key={r.id} className="flex items-center justify-between py-2">
                <span>
                  {r.name} {r.phone ? `· ${r.phone}` : ""}
                </span>
                <div className="flex items-center gap-2">
                  {r.openingBalance !== undefined && (
                    <span className="text-xs text-muted">Opening: {r.openingBalance}</span>
                  )}
                  <Badge tone={r.isActive ? "success" : "danger"}>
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
          {canManageMaster && (
            <form
              onSubmit={handleForm(() => addMedType.mutate())}
              className="mb-4 flex flex-wrap items-end gap-2"
            >
              <Input
                label="Code (e.g. ADVANCE_TEST)"
                value={mtCode}
                onChange={(e) => setMtCode(e.target.value.toUpperCase())}
                required
              />
              <Input
                label="Name"
                value={mtName}
                onChange={(e) => setMtName(e.target.value)}
                required
              />
              {canManagePrices && (
                <Input
                  label="Initial Price"
                  type="number"
                  step="0.01"
                  value={mtPrice}
                  onChange={(e) => setMtPrice(e.target.value)}
                />
              )}
              <Button type="submit">Add Medical Type</Button>
            </form>
          )}
          <div className="divide-y divide-subtle text-sm">
            {(medTypesQ.data?.items ?? []).map((mt) => (
              <div key={mt.id} className="flex items-center justify-between py-2.5">
                <div>
                  <span className="font-medium">{mt.name}</span>{" "}
                  <span className="text-xs text-muted">({mt.code})</span>
                </div>
                <div className="flex items-center gap-3">
                  {canSeePrices && (
                    <>
                      <span className="text-sm font-semibold">
                        {mt.currentPrice ?? "—"}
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
                  <Badge tone={mt.isActive ? "success" : "danger"}>
                    {mt.isActive ? "Active" : "Inactive"}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === "settings" && canManageSettings && (
        <Card title="System Settings">
          <div className="space-y-4 text-sm">
            {(settingsQ.data?.items ?? []).map((s) => (
              <div key={s.key} className="rounded-md border border-subtle bg-surface-alt p-3">
                <div className="font-semibold text-ink">{s.key}</div>
                <pre className="mt-1 overflow-x-auto text-xs text-muted">
                  {JSON.stringify(s.valueJson, null, 2)}
                </pre>
              </div>
            ))}
            <form
              onSubmit={handleForm(() => saveVerifyUrl.mutate())}
              className="flex flex-wrap items-end gap-2"
            >
              <Input
                label="Update Public Verify Base URL"
                placeholder="https://verify.aldohamedical.com"
                value={verifyUrl}
                onChange={(e) => setVerifyUrl(e.target.value)}
                required
              />
              <Button type="submit">Save Setting</Button>
            </form>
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
              className="flex flex-wrap items-end gap-2"
            >
              <Input
                label="New Unit Price"
                type="number"
                step="0.01"
                value={newUnitPrice}
                onChange={(e) => setNewUnitPrice(e.target.value)}
                required
              />
              <Input
                label="Effective From"
                type="date"
                value={newEffectiveFrom}
                onChange={(e) => setNewEffectiveFrom(e.target.value)}
                required
              />
              <Button type="submit">Set New Price</Button>
            </form>
          )}
          <div className="divide-y divide-subtle text-sm">
            {(priceHistoryQ.data?.items ?? []).map((p) => (
              <div key={p.id} className="flex justify-between py-2">
                <span className="font-medium">{p.unitPrice}</span>
                <span className="text-xs text-muted">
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
