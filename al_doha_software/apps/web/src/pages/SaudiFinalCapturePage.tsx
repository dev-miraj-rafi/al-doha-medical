import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Camera,
  Check,
  Grid,
  Printer,
  RefreshCw,
  RotateCcw,
  Upload,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import {
  isoToDotDate,
  isoToShortDotDate,
  parseTypedDotDate,
  todayDhakaIso,
} from "../lib/dateFormat";
import { Alert, Button, Card, Input } from "../components/ui/Primitives";

interface RecordPrefill {
  record: {
    id: string;
    recordCode: string | null;
    passengerName: string;
    passportNoRaw: string;
    dateOfBirth: string | null;
    referenceName: string | null;
    amountPaid: number | null;
  };
}

export function SaudiFinalCapturePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const retakeId = searchParams.get("retakeId");

  const [recordCode, setRecordCode] = useState("");
  const [passengerName, setPassengerName] = useState("");
  const [passportNo, setPassportNo] = useState("");
  const [dobInput, setDobInput] = useState("");
  const [referenceName, setReferenceName] = useState("");
  const [amountPaid, setAmountPaid] = useState("");
  const autoDateIso = todayDhakaIso();

  const [step, setStep] = useState<"FORM" | "CAMERA">("FORM");
  const [gridOn, setGridOn] = useState(true);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [cameraActive, setCameraActive] = useState(false);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const prefillQ = useQuery({
    queryKey: ["saudi-final", "record", retakeId],
    enabled: Boolean(retakeId),
    queryFn: () => apiFetch<RecordPrefill>(`/api/saudi-final/records/${retakeId}`),
  });

  useEffect(() => {
    if (!prefillQ.data?.record) return;
    const r = prefillQ.data.record;
    setRecordCode(r.recordCode ?? "");
    setPassportNo(r.passportNoRaw);
    setPassengerName(r.passengerName);
    setDobInput(isoToDotDate(r.dateOfBirth));
    setReferenceName(r.referenceName ?? "");
    setAmountPaid(r.amountPaid !== null ? String(r.amountPaid) : "");
    setStep("CAMERA");
  }, [prefillQ.data]);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }

  async function startCamera(nextFacing: "environment" | "user" = facingMode) {
    setErr(null);
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      setErr("Camera not available in this browser. Use Upload Photo button.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: nextFacing,
          width: { ideal: 1200 },
          height: { ideal: 1600 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCameraActive(true);
    } catch (e) {
      setErr(
        e instanceof Error
          ? `Could not open camera: ${e.message}. Use Upload Photo button.`
          : "Could not open camera. Use Upload Photo button."
      );
    }
  }

  useEffect(() => {
    if (step === "CAMERA" && !capturedBlob) {
      void startCamera(facingMode);
    }
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, facingMode]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleContinueToCamera(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    if (passportNo.trim().length < 3) {
      setErr("Enter a valid Passport Number (at least 3 characters).");
      return;
    }
    if (passengerName.trim().length < 2) {
      setErr("Enter Passenger Name (at least 2 characters).");
      return;
    }
    if (dobInput.trim() && !parseTypedDotDate(dobInput)) {
      setErr("Enter Date of Birth in dd.mm.yy or dd.mm.yyyy format.");
      return;
    }
    if (amountPaid.trim()) {
      const n = Number(amountPaid);
      if (!Number.isFinite(n) || n < 0) {
        setErr("Enter a valid non-negative Amount Paid.");
        return;
      }
    }
    setStep("CAMERA");
  }

  function handleTakePhoto() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) {
      setErr("Camera feed is not ready yet.");
      return;
    }
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (facingMode === "user") {
      ctx.save();
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      ctx.restore();
    } else {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    }

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setErr("Failed to capture image.");
          return;
        }
        stopCamera();
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setCapturedBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
      },
      "image/jpeg",
      0.94
    );
  }

  function handleFileFallback(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    stopCamera();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setCapturedBlob(file);
    setPreviewUrl(URL.createObjectURL(file));
    setErr(null);
  }

  function handleRetake() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setCapturedBlob(null);
    setPreviewUrl(null);
    void startCamera(facingMode);
  }

  async function saveRecord(openReceipt: boolean) {
    if (!capturedBlob) return;
    setErr(null);
    const dobIso = dobInput.trim() ? parseTypedDotDate(dobInput) : null;
    if (dobInput.trim() && !dobIso) {
      setErr("Enter Date of Birth in dd.mm.yy or dd.mm.yyyy format.");
      return;
    }

    let receiptTab: Window | null = null;
    if (openReceipt) {
      receiptTab = window.open("", "_blank");
    }

    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("recordCode", recordCode.trim());
      fd.append("passengerName", passengerName.trim());
      fd.append("passportNo", passportNo.trim());
      fd.append("dateOfBirth", dobIso ?? "");
      fd.append("referenceName", referenceName.trim());
      if (amountPaid.trim()) {
        fd.append("amountPaid", amountPaid.trim());
      }
      fd.append("photo", capturedBlob, "saudi_final.jpg");

      const res = retakeId
        ? await apiFetch<{ record: { id: string } }>(`/api/saudi-final/records/${retakeId}/photo`, {
            method: "PUT",
            body: fd,
          })
        : await apiFetch<{ record: { id: string } }>("/api/saudi-final/records", {
            method: "POST",
            body: fd,
          });

      await qc.invalidateQueries({ queryKey: ["saudi-final"] });

      if (openReceipt) {
        const receiptUrl = `/saudi-final/receipt/${res.record.id}`;
        if (receiptTab && !receiptTab.closed) {
          receiptTab.location.href = receiptUrl;
        } else {
          window.open(receiptUrl, "_blank");
        }
      }

      navigate("/saudi-final", { replace: true });
    } catch (e) {
      if (receiptTab && !receiptTab.closed) receiptTab.close();
      setErr(e instanceof Error ? e.message : "Failed to save photo");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {step === "FORM" && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-headline text-[24px] font-normal leading-8 tracking-tight text-ink">
              {retakeId ? "Retake Saudi Final Photo" : "New Saudi Final Entry"}
            </h1>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                stopCamera();
                navigate("/saudi-final");
              }}
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </Button>
          </div>

          {err && <Alert tone="danger">{err}</Alert>}

          <Card>
            <form onSubmit={handleContinueToCamera} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="ID"
                  value={recordCode}
                  onChange={(e) => setRecordCode(e.target.value)}
                  placeholder="e.g. SF-101"
                  autoFocus
                />
                <div className="space-y-1.5 text-sm">
                  <span className="block text-xs font-semibold tracking-[0.01em] text-muted">
                    Date (Auto)
                  </span>
                  <div className="flex h-[38px] items-center rounded-lg border border-subtle bg-surface-alt px-3.5 font-mono text-sm font-medium text-muted tabular-nums">
                    {isoToShortDotDate(autoDateIso)}
                  </div>
                </div>
                <Input
                  label="Passenger Name *"
                  value={passengerName}
                  onChange={(e) => setPassengerName(e.target.value)}
                  placeholder="Full name"
                  required
                />
                <Input
                  label="Passport Number *"
                  value={passportNo}
                  onChange={(e) => setPassportNo(e.target.value)}
                  placeholder="e.g. A12345678"
                  className="font-mono uppercase tabular-nums"
                  required
                />
                <div className="space-y-1.5 text-sm">
                  <span className="block text-xs font-semibold tracking-[0.01em] text-muted">
                    Date of Birth
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={dobInput}
                    onChange={(e) => setDobInput(e.target.value)}
                    placeholder="dd.mm.yyyy (e.g. 10.05.1995)"
                    className="h-[38px] w-full rounded-lg border border-subtle bg-surface px-3.5 font-mono text-sm text-ink tabular-nums placeholder:text-muted/60 outline-none transition-colors duration-100 focus:border-accent focus:ring-2 focus:ring-accent/20"
                  />
                  {dobInput.trim().length > 0 && !parseTypedDotDate(dobInput) && (
                    <span className="block text-xs font-medium text-danger">
                      Use dd.mm.yy or dd.mm.yyyy format
                    </span>
                  )}
                </div>
                <Input
                  label="REF"
                  value={referenceName}
                  onChange={(e) => setReferenceName(e.target.value)}
                  placeholder="Reference name"
                />
                <Input
                  label="Amount Paid"
                  type="text"
                  inputMode="decimal"
                  value={amountPaid}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === "" || /^\d*\.?\d*$/.test(v)) setAmountPaid(v);
                  }}
                  onWheel={(e) => e.currentTarget.blur()}
                  placeholder="e.g. 400"
                  className="font-mono tabular-nums"
                />
              </div>

              <div className="border-t border-subtle pt-4">
                <Button type="submit" className="w-full">
                  <Camera className="h-4 w-4" />
                  <span>Open Camera</span>
                </Button>
              </div>
            </form>
          </Card>
        </>
      )}

      {/* Windows Camera-Style Fullscreen Viewfinder (Full-Frame Grid ONLY — Zero Circle) */}
      {step === "CAMERA" && !capturedBlob && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black lg:flex-row">
          <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover ${
                facingMode === "user" ? "-scale-x-100" : ""
              }`}
            />

            {/* Full-Frame 3x3 Camera Grid ONLY (no circular overlay) */}
            {gridOn && (
              <div className="pointer-events-none absolute inset-0">
                <div className="absolute inset-y-0 left-1/3 border-l border-white/55" />
                <div className="absolute inset-y-0 left-2/3 border-l border-white/55" />
                <div className="absolute inset-x-0 top-1/3 border-t border-white/55" />
                <div className="absolute inset-x-0 top-2/3 border-t border-white/55" />
              </div>
            )}

            {/* Minimal Passenger Tag */}
            <div className="pointer-events-none absolute left-4 top-4 rounded-lg bg-black/60 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm">
              {recordCode ? `${recordCode} · ` : ""}
              {passengerName} · <span className="font-mono">{passportNo}</span>
            </div>

            {err && (
              <div className="absolute inset-x-4 bottom-4 rounded-lg bg-red-600/90 px-4 py-2 text-center text-sm font-medium text-white">
                {err}
              </div>
            )}
          </div>

          {/* Right-Side Controls Bar (Windows Camera Style) */}
          <div className="flex shrink-0 items-center justify-around gap-3 border-t border-white/15 bg-neutral-950 px-4 py-4 text-white lg:w-32 lg:flex-col lg:justify-center lg:gap-7 lg:border-l lg:border-t-0">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                if (retakeId) {
                  navigate("/saudi-final");
                } else {
                  setStep("FORM");
                }
              }}
              className="flex flex-col items-center gap-1 rounded-xl p-2 text-xs font-medium text-white/80 transition hover:bg-white/10 hover:text-white"
            >
              <ArrowLeft className="h-5 w-5" />
              <span>{retakeId ? "Cancel" : "Back"}</span>
            </button>

            <button
              type="button"
              onClick={() => setGridOn((v) => !v)}
              className={`flex flex-col items-center gap-1 rounded-xl p-2 text-xs font-semibold transition ${
                gridOn ? "bg-sky-600 text-white" : "text-white/75 hover:bg-white/10"
              }`}
            >
              <Grid className="h-5 w-5" />
              <span>Grid {gridOn ? "ON" : "OFF"}</span>
            </button>

            {/* Big Windows Camera Shutter Button */}
            <button
              type="button"
              aria-label="Take Photo"
              disabled={!cameraActive}
              onClick={handleTakePhoto}
              className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-white bg-white/15 shadow-lg transition hover:scale-105 active:scale-95 disabled:opacity-40"
            >
              <span className="h-14 w-14 rounded-full bg-white" />
            </button>

            <button
              type="button"
              onClick={() =>
                setFacingMode((m) => (m === "environment" ? "user" : "environment"))
              }
              className="flex flex-col items-center gap-1 rounded-xl p-2 text-xs font-medium text-white/80 transition hover:bg-white/10 hover:text-white"
            >
              <RefreshCw className="h-5 w-5" />
              <span>Flip</span>
            </button>

            <label className="flex cursor-pointer flex-col items-center gap-1 rounded-xl p-2 text-xs font-medium text-white/80 transition hover:bg-white/10 hover:text-white">
              <Upload className="h-5 w-5" />
              <span>File</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileFallback}
              />
            </label>
          </div>
        </div>
      )}

      {/* Preview + Save / Save & Print A5 Money Receipt / Retake */}
      {step === "CAMERA" && capturedBlob && previewUrl && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-headline text-[24px] font-normal leading-8 tracking-tight text-ink">
              Photo Preview
            </h1>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                stopCamera();
                navigate("/saudi-final");
              }}
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to List</span>
            </Button>
          </div>

          {err && <Alert tone="danger">{err}</Alert>}

          <Card>
            <div className="grid gap-6 md:grid-cols-[1.2fr_1fr]">
              <div className="overflow-hidden rounded-xl border border-subtle bg-slate-900">
                <img
                  src={previewUrl}
                  alt="Captured Saudi Final preview"
                  className="max-h-[62vh] w-full object-contain"
                />
              </div>

              <div className="flex flex-col justify-between gap-5">
                <div className="space-y-2.5 rounded-xl border border-subtle bg-surface-alt p-4 text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">ID</span>
                    <strong className="font-mono font-medium text-ink tabular-nums">
                      {recordCode || "—"}
                    </strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">Name</span>
                    <strong className="text-right font-semibold text-ink">{passengerName}</strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">Passport</span>
                    <strong className="font-mono font-semibold text-accent tabular-nums">
                      {passportNo}
                    </strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">DOB</span>
                    <strong className="font-mono font-medium text-ink tabular-nums">
                      {dobInput || "—"}
                    </strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">REF</span>
                    <strong className="text-right font-medium text-ink">
                      {referenceName || "—"}
                    </strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">Date</span>
                    <strong className="font-mono font-medium text-ink tabular-nums">
                      {isoToShortDotDate(autoDateIso)}
                    </strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">Amount Paid</span>
                    <strong className="font-mono font-medium text-ink tabular-nums">
                      {amountPaid ? `${amountPaid} /=` : "—"}
                    </strong>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5">
                  <Button
                    type="button"
                    variant="success"
                    disabled={saving}
                    onClick={() => void saveRecord(false)}
                    className="w-full"
                  >
                    <Check className="h-4 w-4" />
                    <span>{saving ? "Saving..." : "Save Photo"}</span>
                  </Button>

                  <Button
                    type="button"
                    disabled={saving}
                    onClick={() => void saveRecord(true)}
                    className="w-full"
                  >
                    <Printer className="h-4 w-4" />
                    <span>Save &amp; Money Receipt (A5)</span>
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    disabled={saving}
                    onClick={handleRetake}
                    className="w-full border-danger/30 text-danger hover:border-danger hover:bg-danger hover:text-white"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Retake</span>
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}
