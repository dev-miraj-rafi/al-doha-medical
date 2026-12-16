import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PERMISSIONS, SAUDI_FINAL_STATUSES } from "@aldoha/shared";
import {
  Camera,
  Download,
  Edit3,
  Eye,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { Alert, Badge, Button, Card, Input, Modal, Select } from "../components/ui/Primitives";
import { apiFetch, apiFetchBlob } from "../lib/api";
import { useAuth } from "../lib/authContext";

interface ReferenceItem {
  id: string;
  name: string;
}

interface SaudiFinalRecordItem {
  id: string;
  patientId: string | null;
  patientCode: string | null;
  passengerName: string;
  passportNoRaw: string;
  passportNoNorm: string;
  referenceId: string | null;
  referenceName: string | null;
  notes: string | null;
  hasPhoto: boolean;
  widthPx: number | null;
  heightPx: number | null;
  byteSize: number | null;
  capturedAt: string;
  capturedByName: string | null;
  status: "ACTIVE" | "EXPORTED" | "PURGED";
  lastExportedAt: string | null;
  purgedAt: string | null;
}

export function SaudiFinalPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();

  const canCapture = hasPermission(PERMISSIONS.SAUDI_FINAL_CAPTURE);
  const canManage = hasPermission(PERMISSIONS.SAUDI_FINAL_MANAGE);
  const canPurge = hasPermission(PERMISSIONS.SETTINGS_MANAGE);

  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; message: string } | null>(
    null
  );

  // Capture Form State
  const [passportNo, setPassportNo] = useState("");
  const [passengerName, setPassengerName] = useState("");
  const [linkedPatient, setLinkedPatient] = useState<{
    id: string;
    patientCode: string;
    fullName: string;
  } | null>(null);
  const [referenceId, setReferenceId] = useState("");
  const [notes, setNotes] = useState("");

  // Webcam / Photo State
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Management List & Filters
  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // View & Edit Modals
  const [viewingRecord, setViewingRecord] = useState<SaudiFinalRecordItem | null>(null);
  const [editingRecord, setEditingRecord] = useState<SaudiFinalRecordItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editPassport, setEditPassport] = useState("");
  const [editRefId, setEditRefId] = useState("");
  const [editNotes, setEditNotes] = useState("");

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const refsQuery = useQuery({
    queryKey: ["master", "references"],
    queryFn: () => apiFetch<{ items: ReferenceItem[] }>("/api/master/references?activeOnly=true"),
    enabled: canCapture || canManage,
  });

  const recordsQuery = useQuery({
    queryKey: ["saudi-final", "records", search, fromDate, toDate, statusFilter],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (search.trim()) sp.set("search", search.trim());
      if (fromDate) sp.set("fromDate", fromDate);
      if (toDate) sp.set("toDate", toDate);
      if (statusFilter) sp.set("status", statusFilter);
      return apiFetch<{ records: SaudiFinalRecordItem[] }>(
        `/api/saudi-final/records?${sp.toString()}`
      );
    },
    enabled: canManage,
  });

  const stopWebcam = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  const startWebcam = async () => {
    setFeedback(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setFeedback({
        tone: "danger",
        message: "Live webcam API is unavailable in this browser/origin. Use file upload instead.",
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1200 }, height: { ideal: 1600 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setCapturedBlob(null);
      setCameraActive(true);
    } catch {
      setFeedback({
        tone: "danger",
        message: "Unable to access camera. Check browser permissions or upload a photo file.",
      });
    }
  };

  const captureFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    canvas.width = video.videoWidth || 900;
    canvas.height = video.videoHeight || 1200;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setCapturedBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
        stopWebcam();
      },
      "image/jpeg",
      0.95
    );
  };

  const handleFileFallback = (file: File | undefined) => {
    if (!file) return;
    stopWebcam();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setCapturedBlob(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const lookupPassport = async () => {
    if (passportNo.trim().length < 3) {
      setFeedback({ tone: "danger", message: "Enter at least 3 passport characters to lookup." });
      return;
    }
    try {
      const res = await apiFetch<{
        matched: boolean;
        patient: { id: string; patientCode: string; fullName: string } | null;
      }>(`/api/saudi-final/lookup?passportNo=${encodeURIComponent(passportNo.trim())}`);
      if (res.matched && res.patient) {
        setLinkedPatient(res.patient);
        if (!passengerName.trim()) setPassengerName(res.patient.fullName);
        setFeedback({
          tone: "success",
          message: `Matched existing patient ${res.patient.patientCode} (${res.patient.fullName}).`,
        });
      } else {
        setLinkedPatient(null);
        setFeedback({
          tone: "success",
          message: "No existing patient found — will save as standalone Saudi Final passenger.",
        });
      }
    } catch (err) {
      setFeedback({ tone: "danger", message: (err as Error).message });
    }
  };

  const saveCaptureMut = useMutation({
    mutationFn: async () => {
      if (!capturedBlob) throw new Error("Capture webcam photo or select an image file first.");
      const fd = new FormData();
      fd.append("photo", capturedBlob, "saudi-final.jpg");
      fd.append("passengerName", passengerName.trim());
      fd.append("passportNo", passportNo.trim());
      if (linkedPatient?.id) fd.append("patientId", linkedPatient.id);
      if (referenceId) fd.append("referenceId", referenceId);
      if (notes.trim()) fd.append("notes", notes.trim());
      return apiFetch("/api/saudi-final/records", { method: "POST", body: fd });
    },
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Saudi Final live photo saved to R2 storage." });
      setPassportNo("");
      setPassengerName("");
      setLinkedPatient(null);
      setReferenceId("");
      setNotes("");
      setCapturedBlob(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      void qc.invalidateQueries({ queryKey: ["saudi-final"] });
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const exportZipMut = useMutation({
    mutationFn: () =>
      apiFetchBlob("/api/saudi-final/export-zip", {
        method: "POST",
        body: JSON.stringify({ recordIds: selectedIds }),
      }),
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `saudi-final-export-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setFeedback({
        tone: "success",
        message: `Exported ${selectedIds.length} passenger photos in ZIP (ready for WhatsApp sharing).`,
      });
      setSelectedIds([]);
      void qc.invalidateQueries({ queryKey: ["saudi-final"] });
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const updateMetaMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/saudi-final/records/${editingRecord!.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          passengerName: editName,
          passportNo: editPassport,
          referenceId: editRefId || null,
          notes: editNotes || null,
        }),
      }),
    onSuccess: () => {
      setFeedback({ tone: "success", message: "Saudi Final passenger details updated." });
      setEditingRecord(null);
      void qc.invalidateQueries({ queryKey: ["saudi-final"] });
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  const purgeMut = useMutation({
    mutationFn: () =>
      apiFetch<{ purgedCount: number; retentionDays: number }>("/api/saudi-final/purge-expired", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    onSuccess: (data) => {
      setFeedback({
        tone: "success",
        message: `${data.retentionDays}-day retention purge complete: ${data.purgedCount} expired R2 image(s) permanently removed; metadata preserved.`,
      });
      void qc.invalidateQueries({ queryKey: ["saudi-final"] });
    },
    onError: (err: Error) => setFeedback({ tone: "danger", message: err.message }),
  });

  if (!canCapture && !canManage) {
    return <Alert tone="danger">Access denied to Saudi Final Management.</Alert>;
  }

  const references = refsQuery.data?.items ?? [];
  const records = recordsQuery.data?.records ?? [];
  const exportableIds = records.filter((r) => r.hasPhoto).map((r) => r.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-ink">Saudi Final Photo Management</h1>
        <p className="text-xs text-muted">
          Lightweight live webcam capture on Cloudflare R2 with batch WhatsApp ZIP export &amp;
          60-day automatic image retention (passenger metadata kept permanently).
        </p>
      </div>

      {feedback && (
        <Alert tone={feedback.tone}>
          <div className="flex items-center justify-between gap-4">
            <span>{feedback.message}</span>
            <button type="button" className="text-xs underline" onClick={() => setFeedback(null)}>
              Dismiss
            </button>
          </div>
        </Alert>
      )}

      {/* CAPTURE PANEL */}
      {canCapture && (
        <Card title="Live Saudi Final Photo Capture">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                saveCaptureMut.mutate();
              }}
            >
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Input
                    label="Passport Number"
                    value={passportNo}
                    onChange={(e) => {
                      setPassportNo(e.target.value);
                      setLinkedPatient(null);
                    }}
                    placeholder="e.g. A12345678"
                    required
                  />
                </div>
                <Button type="button" variant="secondary" onClick={() => void lookupPassport()}>
                  <Search className="h-3.5 w-3.5" /> Lookup
                </Button>
              </div>

              {linkedPatient && (
                <div className="rounded bg-emerald-500/10 px-3 py-1.5 text-xs text-success">
                  Linked Patient: <strong>{linkedPatient.patientCode}</strong> (
                  {linkedPatient.fullName})
                </div>
              )}

              <Input
                label="Passenger Full Name"
                value={passengerName}
                onChange={(e) => setPassengerName(e.target.value)}
                required
              />

              <Select
                label="Reference (Optional)"
                value={referenceId}
                onChange={(e) => setReferenceId(e.target.value)}
              >
                <option value="">Walk-In / None</option>
                {references.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>

              <Input label="Notes (Optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />

              <div className="pt-2">
                <Button type="submit" disabled={!capturedBlob || saveCaptureMut.isPending}>
                  Save Saudi Final Photo
                </Button>
              </div>
            </form>

            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {!cameraActive ? (
                  <Button type="button" variant="secondary" onClick={() => void startWebcam()}>
                    <Camera className="h-3.5 w-3.5" /> Start Live Camera
                  </Button>
                ) : (
                  <Button type="button" onClick={captureFrame}>
                    <Camera className="h-3.5 w-3.5" /> Capture Photo
                  </Button>
                )}
                {capturedBlob && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      if (previewUrl) URL.revokeObjectURL(previewUrl);
                      setPreviewUrl(null);
                      setCapturedBlob(null);
                      void startWebcam();
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Retake
                  </Button>
                )}
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-subtle bg-surface-alt px-3 py-1.5 text-xs font-medium text-ink hover:bg-app">
                  <Upload className="h-3.5 w-3.5" /> Upload File
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/tiff"
                    className="hidden"
                    onChange={(e) => handleFileFallback(e.target.files?.[0])}
                  />
                </label>
              </div>

              <div className="flex min-h-[240px] items-center justify-center rounded-lg border border-dashed border-subtle bg-surface-alt p-2">
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  className={cameraActive ? "max-h-64 rounded" : "hidden"}
                />
                <canvas ref={canvasRef} className="hidden" />
                {!cameraActive && previewUrl && (
                  <img
                    src={previewUrl}
                    alt="Saudi Final preview"
                    className="max-h-64 rounded object-contain"
                  />
                )}
                {!cameraActive && !previewUrl && (
                  <span className="text-xs text-muted">
                    Start live camera or upload a photo to preview
                  </span>
                )}
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* MANAGEMENT LIST & ZIP EXPORT */}
      {canManage && (
        <Card
          title="Saudi Final Records & Batch WhatsApp ZIP Export"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                disabled={selectedIds.length === 0 || exportZipMut.isPending}
                onClick={() => exportZipMut.mutate()}
              >
                <Download className="h-3.5 w-3.5" /> Export Selected ZIP ({selectedIds.length})
              </Button>
              {canPurge && (
                <Button
                  size="sm"
                  variant="danger"
                  disabled={purgeMut.isPending}
                  onClick={() => purgeMut.mutate()}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Purge 60+ Days
                </Button>
              )}
            </div>
          }
        >
          <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-4">
            <Input
              placeholder="Search name or passport..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              {SAUDI_FINAL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-subtle text-muted">
                <tr>
                  <th className="py-2">
                    <input
                      type="checkbox"
                      checked={
                        exportableIds.length > 0 &&
                        exportableIds.every((id) => selectedIds.includes(id))
                      }
                      onChange={(e) => setSelectedIds(e.target.checked ? exportableIds : [])}
                    />
                  </th>
                  <th className="py-2">Passenger Name</th>
                  <th className="py-2">Passport No</th>
                  <th className="py-2">Patient ID</th>
                  <th className="py-2">Reference</th>
                  <th className="py-2">Captured Date</th>
                  <th className="py-2">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {records.map((rec) => (
                  <tr key={rec.id} className="border-b border-subtle/50">
                    <td className="py-2">
                      <input
                        type="checkbox"
                        disabled={!rec.hasPhoto}
                        checked={selectedIds.includes(rec.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked ? [...prev, rec.id] : prev.filter((x) => x !== rec.id)
                          )
                        }
                      />
                    </td>
                    <td className="py-2 font-medium text-ink">{rec.passengerName}</td>
                    <td className="py-2 font-mono">{rec.passportNoRaw}</td>
                    <td className="py-2 font-mono text-muted">{rec.patientCode ?? "Standalone"}</td>
                    <td className="py-2">{rec.referenceName ?? "-"}</td>
                    <td className="py-2">{new Date(rec.capturedAt).toLocaleString()}</td>
                    <td className="py-2">
                      <Badge
                        tone={
                          rec.status === "PURGED"
                            ? "danger"
                            : rec.status === "EXPORTED"
                              ? "success"
                              : "neutral"
                        }
                      >
                        {rec.status}
                      </Badge>
                    </td>
                    <td className="py-2 text-right space-x-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setViewingRecord(rec)}
                      >
                        <Eye className="h-3 w-3" /> {rec.hasPhoto ? "Photo" : "Details"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingRecord(rec);
                          setEditName(rec.passengerName);
                          setEditPassport(rec.passportNoRaw);
                          setEditRefId(rec.referenceId ?? "");
                          setEditNotes(rec.notes ?? "");
                        }}
                      >
                        <Edit3 className="h-3 w-3" /> Edit
                      </Button>
                    </td>
                  </tr>
                ))}
                {records.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-muted">
                      No Saudi Final records match filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* VIEW PHOTO MODAL */}
      <Modal
        open={Boolean(viewingRecord)}
        title={`Saudi Final — ${viewingRecord?.passengerName ?? ""}`}
        onClose={() => setViewingRecord(null)}
      >
        {viewingRecord && (
          <div className="space-y-3 text-xs">
            <div>
              Passport: <strong className="font-mono">{viewingRecord.passportNoRaw}</strong> ·
              Status: <strong>{viewingRecord.status}</strong>
            </div>
            {viewingRecord.hasPhoto ? (
              <div className="flex justify-center rounded border border-subtle bg-surface-alt p-3">
                <img
                  src={`/api/saudi-final/records/${viewingRecord.id}/photo`}
                  alt={viewingRecord.passengerName}
                  className="max-h-96 rounded object-contain"
                />
              </div>
            ) : (
              <Alert tone="info">
                Photograph was permanently purged on{" "}
                {viewingRecord.purgedAt
                  ? new Date(viewingRecord.purgedAt).toLocaleString()
                  : "retention expiry"}
                . Passenger metadata remains preserved.
              </Alert>
            )}
          </div>
        )}
      </Modal>

      {/* EDIT METADATA MODAL */}
      <Modal
        open={Boolean(editingRecord)}
        title="Edit Saudi Final Passenger Details"
        onClose={() => setEditingRecord(null)}
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            updateMetaMut.mutate();
          }}
        >
          <Input
            label="Passenger Name"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            required
          />
          <Input
            label="Passport Number"
            value={editPassport}
            onChange={(e) => setEditPassport(e.target.value)}
            required
          />
          <Select
            label="Reference"
            value={editRefId}
            onChange={(e) => setEditRefId(e.target.value)}
          >
            <option value="">Walk-In / None</option>
            {references.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
          <Input label="Notes" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditingRecord(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateMetaMut.isPending}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
