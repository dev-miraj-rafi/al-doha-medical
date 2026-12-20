import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Camera,
  Check,
  Grid,
  RefreshCw,
  RotateCcw,
  Upload,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import { Alert, Button, Card, Input } from "../components/ui/Primitives";

interface RecordPrefill {
  record: {
    id: string;
    passengerName: string;
    passportNoRaw: string;
  };
}

export function SaudiFinalCapturePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const retakeId = searchParams.get("retakeId");

  const [passportNo, setPassportNo] = useState("");
  const [passengerName, setPassengerName] = useState("");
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
    setPassportNo(prefillQ.data.record.passportNoRaw);
    setPassengerName(prefillQ.data.record.passengerName);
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
      setErr("Camera not available in this browser. Use Choose Photo below.");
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
          ? `Could not open camera: ${e.message}. You can choose a photo below.`
          : "Could not open camera. You can choose a photo below."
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

  async function handleSave() {
    if (!capturedBlob) return;
    setErr(null);
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("passengerName", passengerName.trim());
      fd.append("passportNo", passportNo.trim());
      fd.append("photo", capturedBlob, "saudi_final.jpg");

      if (retakeId) {
        await apiFetch(`/api/saudi-final/records/${retakeId}/photo`, {
          method: "PUT",
          body: fd,
        });
      } else {
        await apiFetch("/api/saudi-final/records", {
          method: "POST",
          body: fd,
        });
      }
      await qc.invalidateQueries({ queryKey: ["saudi-final"] });
      navigate("/saudi-final", { replace: true });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save photo");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-ink">
          {retakeId ? "Retake Saudi Final Photo" : "Take Saudi Final Photo"}
        </h1>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            stopCamera();
            navigate("/saudi-final");
          }}
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>
      </div>

      {err && <Alert tone="danger">{err}</Alert>}

      {/* Step 1: Enter Passport and Name */}
      {step === "FORM" && (
        <Card className="p-6">
          <form onSubmit={handleContinueToCamera} className="space-y-4">
            <Input
              label="Passport Number *"
              value={passportNo}
              onChange={(e) => setPassportNo(e.target.value)}
              placeholder="e.g. A12345678"
              autoFocus
              required
            />
            <Input
              label="Passenger Name *"
              value={passengerName}
              onChange={(e) => setPassengerName(e.target.value)}
              placeholder="Full name"
              required
            />
            <div className="pt-2">
              <Button type="submit" className="w-full py-3 text-base">
                <Camera className="h-5 w-5" />
                Open Camera
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Step 2: Centered Camera Box (NOT Fullscreen) with Framing Grid On/Off */}
      {step === "CAMERA" && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-base font-bold text-ink">
                  {passengerName || "..."}
                </div>
                <div className="font-mono text-sm font-semibold text-accent">
                  {passportNo || "..."}
                </div>
              </div>
              {!retakeId && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    stopCamera();
                    setStep("FORM");
                  }}
                >
                  Edit Info
                </Button>
              )}
            </div>
          </Card>

          <Card className="mx-auto max-w-xl p-3 sm:p-4">
            {/* Toolbar above box */}
            {!capturedBlob && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setGridOn((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    gridOn
                      ? "border-accent bg-accent text-accent-fg"
                      : "border-subtle bg-surface-alt text-ink hover:border-accent"
                  }`}
                >
                  <Grid className="h-3.5 w-3.5" />
                  Framing Grid: {gridOn ? "ON" : "OFF"}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setFacingMode((m) => (m === "environment" ? "user" : "environment"))
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-subtle bg-surface-alt px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-accent"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Switch Camera
                </button>
              </div>
            )}

            {/* Large Centered Camera / Preview Box */}
            <div className="relative mx-auto aspect-[3/4] w-full overflow-hidden rounded-xl border-2 border-subtle bg-slate-900 sm:aspect-[4/3]">
              {!capturedBlob ? (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`h-full w-full object-cover ${
                      facingMode === "user" ? "-scale-x-100" : ""
                    }`}
                  />

                  {/* Framing Grid Overlay (Rule of Thirds + Portrait Oval) */}
                  {gridOn && (
                    <div className="pointer-events-none absolute inset-0">
                      <div className="absolute inset-y-0 left-1/3 border-l border-white/50" />
                      <div className="absolute inset-y-0 left-2/3 border-l border-white/50" />
                      <div className="absolute inset-x-0 top-1/3 border-t border-white/50" />
                      <div className="absolute inset-x-0 top-2/3 border-t border-white/50" />
                      <div className="absolute left-1/2 top-1/2 h-[66%] w-[52%] -translate-x-1/2 -translate-y-[54%] rounded-[50%] border-2 border-dashed border-sky-300/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.18)]" />
                    </div>
                  )}

                  {!cameraActive && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900/80 p-4 text-center text-sm text-white/90">
                      <Camera className="h-8 w-8 opacity-70" />
                      <span>Starting camera...</span>
                    </div>
                  )}
                </>
              ) : (
                previewUrl && (
                  <img
                    src={previewUrl}
                    alt="Captured passenger preview"
                    className="h-full w-full object-contain bg-slate-950"
                  />
                )
              )}
              <canvas ref={canvasRef} className="hidden" />
            </div>

            {/* Action Buttons Below Box */}
            {!capturedBlob ? (
              <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                <Button
                  type="button"
                  disabled={!cameraActive}
                  onClick={handleTakePhoto}
                  className="flex-1 py-3 text-base"
                >
                  <Camera className="h-5 w-5" />
                  Take Photo
                </Button>
                <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-subtle bg-surface-alt px-4 py-2.5 text-sm font-semibold text-ink transition hover:border-accent">
                  <Upload className="h-4 w-4" />
                  Choose Photo
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={handleFileFallback}
                  />
                </label>
              </div>
            ) : (
              <div className="mt-4 flex items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={saving}
                  onClick={handleRetake}
                  className="flex-1 py-3 text-base"
                >
                  <RotateCcw className="h-4 w-4" />
                  Retake
                </Button>
                <Button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="flex-1 py-3 text-base"
                >
                  <Check className="h-5 w-5" />
                  {saving ? "Saving..." : "Save"}
                </Button>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
