import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Camera,
  Check,
  FlipHorizontal2,
  Grid3X3,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Timer,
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

type FrameMode = "3:4" | "4:3" | "FULL";
type TimerSeconds = 0 | 2 | 5;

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

  // Windows-Camera style controls
  const [frameMode, setFrameMode] = useState<FrameMode>("3:4");
  const [gridOn, setGridOn] = useState(true);
  const [mirrored, setMirrored] = useState(false);
  const [timerSec, setTimerSec] = useState<TimerSeconds>(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [shutterFlash, setShutterFlash] = useState(false);

  // Devices, stream resolution & zoom
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string>("");
  const [cameraActive, setCameraActive] = useState(false);
  const [streamMeta, setStreamMeta] = useState<{
    width: number;
    height: number;
    label: string;
  } | null>(null);

  const [zoom, setZoom] = useState(1);
  const [hwZoomRange, setHwZoomRange] = useState<{ min: number; max: number; step: number } | null>(
    null
  );

  // Exact measured stage size for guaranteed WYSIWYG frame geometry on all viewports
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const stageRef = useRef<HTMLDivElement | null>(null);

  // Capture result
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [capturedDims, setCapturedDims] = useState<{ width: number; height: number } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const countdownTimerRef = useRef<number | null>(null);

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

  const clearCountdown = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
  }, []);

  const stopCamera = useCallback(() => {
    clearCountdown();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setStreamMeta(null);
    setHwZoomRange(null);
  }, [clearCountdown]);

  const startCamera = useCallback(
    async (opts?: { deviceId?: string; facing?: "environment" | "user" }) => {
      setErr(null);
      stopCamera();
      setZoom(1);

      if (!navigator.mediaDevices?.getUserMedia) {
        setErr("Camera not available in this browser. Use Upload Photo instead.");
        return;
      }

      const targetDeviceId = opts?.deviceId ?? activeDeviceId;
      const targetFacing = opts?.facing ?? facingMode;

      const preferredVideo: MediaTrackConstraints = targetDeviceId
        ? {
            deviceId: { exact: targetDeviceId },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          }
        : {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          };

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: preferredVideo,
          audio: false,
        });
      } catch {
        // Graceful fallback for older USB/built-in clinic webcams that reject HD constraints
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: targetDeviceId ? { deviceId: { exact: targetDeviceId } } : true,
            audio: false,
          });
        } catch (e) {
          setErr(
            e instanceof Error
              ? `Could not open camera: ${e.message}`
              : "Could not open camera. Check permission or use Upload Photo."
          );
          return;
        }
      }

      streamRef.current = stream;
      const videoTrack = stream.getVideoTracks()[0];

      // Inspect hardware zoom capabilities if exposed by browser/driver
      if (videoTrack && typeof videoTrack.getCapabilities === "function") {
        const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
          zoom?: { min: number; max: number; step?: number };
        };
        if (caps.zoom && caps.zoom.max > caps.zoom.min) {
          setHwZoomRange({
            min: caps.zoom.min,
            max: Math.min(caps.zoom.max, 3),
            step: caps.zoom.step ?? 0.1,
          });
          setZoom(caps.zoom.min);
        }
      }

      // Enumerate all connected video devices now that permission is granted
      if (navigator.mediaDevices.enumerateDevices) {
        try {
          const all = await navigator.mediaDevices.enumerateDevices();
          const cams = all.filter((d) => d.kind === "videoinput");
          setVideoDevices(cams);
          const currentId = videoTrack?.getSettings().deviceId ?? "";
          if (currentId) setActiveDeviceId(currentId);
        } catch {
          // ignore enumeration errors
        }
      }

      const settings = videoTrack?.getSettings();
      if (settings?.facingMode === "user") {
        setMirrored(true);
      } else if (settings?.facingMode === "environment") {
        setMirrored(false);
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }

      const w = settings?.width ?? videoRef.current?.videoWidth ?? 0;
      const h = settings?.height ?? videoRef.current?.videoHeight ?? 0;
      setStreamMeta({
        width: w,
        height: h,
        label: videoTrack?.label || "Camera",
      });
      setCameraActive(true);
    },
    [activeDeviceId, facingMode, stopCamera]
  );

  // Lock page scroll while fullscreen camera portal is active
  const cameraOpen = step === "CAMERA" && !capturedBlob;

  useEffect(() => {
    if (!cameraOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [cameraOpen]);

  // Measure the viewfinder stage content box reliably for exact aspect-ratio framing on every viewport
  useEffect(() => {
    if (!cameraOpen) return;
    const el = stageRef.current;
    if (!el) return;

    function measureFromElement(node: HTMLDivElement) {
      const style = window.getComputedStyle(node);
      const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      setStageSize({
        w: Math.max(0, node.clientWidth - padX),
        h: Math.max(0, node.clientHeight - padY),
      });
    }

    measureFromElement(el);
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (entry) {
          setStageSize({
            w: Math.max(0, entry.contentRect.width),
            h: Math.max(0, entry.contentRect.height),
          });
        } else if (stageRef.current) {
          measureFromElement(stageRef.current);
        }
      });
      ro.observe(el);
      return () => ro.disconnect();
    }
    const onResize = () => {
      if (stageRef.current) measureFromElement(stageRef.current);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [cameraOpen]);

  useEffect(() => {
    if (cameraOpen) {
      void startCamera();
    }
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraOpen]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Apply hardware zoom smoothly when supported
  const applyZoom = useCallback(
    async (nextZoom: number) => {
      const minZ = hwZoomRange?.min ?? 1;
      const maxZ = hwZoomRange?.max ?? 2;
      const clamped = Math.max(minZ, Math.min(maxZ, Number(nextZoom.toFixed(2))));
      setZoom(clamped);

      if (hwZoomRange && streamRef.current) {
        const track = streamRef.current.getVideoTracks()[0];
        if (track && typeof track.applyConstraints === "function") {
          try {
            await track.applyConstraints({
              advanced: [{ zoom: clamped } as MediaTrackConstraintSet],
            });
          } catch {
            // fallback gracefully if driver rejects zoom constraint
          }
        }
      }
    },
    [hwZoomRange]
  );

  const captureExactFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) {
      setErr("Camera feed is not ready yet.");
      return;
    }

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const videoAspect = vw / vh;
    const targetAspect =
      frameMode === "3:4" ? 3 / 4 : frameMode === "4:3" ? 4 / 3 : videoAspect;

    // 1. Exact cover crop matching visible viewfinder aspect ratio
    let baseW = vw;
    let baseH = vh;
    if (videoAspect > targetAspect) {
      baseW = vh * targetAspect;
    } else {
      baseH = vw / targetAspect;
    }

    // 2. Apply WYSIWYG digital zoom (when hardware zoom is not active)
    const digitalZoom = hwZoomRange ? 1 : zoom;
    const sw = baseW / digitalZoom;
    const sh = baseH / digitalZoom;
    const sx = (vw - sw) / 2;
    const sy = (vh - sh) / 2;

    // 3. Scale cleanly to high-resolution output (capped at 1600px longest side matching server spec)
    const maxEdge = 1600;
    const scale = Math.min(1, maxEdge / Math.max(sw, sh));
    const outW = Math.max(1, Math.round(sw * scale));
    const outH = Math.max(1, Math.round(sh * scale));

    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    ctx.save();
    if (mirrored) {
      ctx.translate(outW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
    ctx.restore();

    // Subtle Windows Camera shutter flash
    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 140);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setErr("Failed to capture image.");
          return;
        }
        stopCamera();
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setCapturedBlob(blob);
        setCapturedDims({ width: outW, height: outH });
        setPreviewUrl(URL.createObjectURL(blob));
      },
      "image/jpeg",
      0.94
    );
  }, [frameMode, hwZoomRange, mirrored, previewUrl, stopCamera, zoom]);

  const handleTriggerShutter = useCallback(() => {
    if (!cameraActive || countdown !== null) return;
    if (timerSec === 0) {
      captureExactFrame();
      return;
    }
    let remaining = timerSec;
    setCountdown(remaining);
    countdownTimerRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearCountdown();
        captureExactFrame();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  }, [cameraActive, captureExactFrame, clearCountdown, countdown, timerSec]);

  const handleExitCamera = useCallback(() => {
    stopCamera();
    if (retakeId) {
      navigate("/saudi-final");
    } else {
      setStep("FORM");
    }
  }, [navigate, retakeId, stopCamera]);

  // Windows Camera Keyboard Shortcuts: Space / Enter = Snap, Escape = Back, G = Grid
  useEffect(() => {
    if (!cameraOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (countdown !== null) {
          clearCountdown();
        } else {
          handleExitCamera();
        }
      } else if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        handleTriggerShutter();
      } else if (e.key.toLowerCase() === "g") {
        setGridOn((v) => !v);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cameraOpen, clearCountdown, countdown, handleExitCamera, handleTriggerShutter]);

  function handleSwitchCamera() {
    if (videoDevices.length > 1) {
      const idx = videoDevices.findIndex((d) => d.deviceId === activeDeviceId);
      const next = videoDevices[(idx + 1) % videoDevices.length]!;
      setActiveDeviceId(next.deviceId);
      void startCamera({ deviceId: next.deviceId });
      return;
    }
    const nextFacing = facingMode === "environment" ? "user" : "environment";
    setFacingMode(nextFacing);
    setActiveDeviceId("");
    void startCamera({ deviceId: "", facing: nextFacing });
  }

  function handleCycleTimer() {
    setTimerSec((t) => (t === 0 ? 2 : t === 2 ? 5 : 0));
  }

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

  function handleFileFallback(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    stopCamera();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setCapturedBlob(file);
    setCapturedDims(null);
    setPreviewUrl(URL.createObjectURL(file));
    setErr(null);
  }

  function handleRetake() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setCapturedBlob(null);
    setCapturedDims(null);
    setPreviewUrl(null);
    setStep("CAMERA");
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
      fd.append("passportNo", passportNo.trim().toUpperCase());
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

  // Compute exact pixel dimensions for the WYSIWYG capture box inside stageRef
  const digitalPreviewScale = hwZoomRange ? 1 : zoom;
  const sensorRatio =
    streamMeta && streamMeta.width > 0 && streamMeta.height > 0
      ? streamMeta.width / streamMeta.height
      : 16 / 9;
  const targetRatio =
    frameMode === "3:4" ? 3 / 4 : frameMode === "4:3" ? 4 / 3 : sensorRatio;

  const availW = Math.max(180, stageSize.w - 4);
  const availH = Math.max(180, stageSize.h - 4);
  let frameBoxW = availW;
  let frameBoxH = frameBoxW / targetRatio;
  if (frameBoxH > availH) {
    frameBoxH = availH;
    frameBoxW = frameBoxH * targetRatio;
  }
  if (frameBoxW > availW) {
    frameBoxW = availW;
    frameBoxH = frameBoxW / targetRatio;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* ===================== STEP 1: BALANCED ENTRY FORM ===================== */}
      {step === "FORM" && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-headline text-[24px] leading-8 text-ink">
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

                {/* Full-Width Passenger Name so long names fit cleanly and remaining 4 fields balance 2x2 */}
                <div className="sm:col-span-2">
                  <Input
                    label="Passenger Name *"
                    value={passengerName}
                    onChange={(e) => setPassengerName(e.target.value)}
                    placeholder="Enter passenger full name"
                    required
                  />
                </div>

                <Input
                  label="Passport Number *"
                  value={passportNo}
                  onChange={(e) => setPassportNo(e.target.value.toUpperCase())}
                  placeholder="e.g. A12345678"
                  className="font-mono tabular-nums"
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
                    className="h-[38px] w-full rounded-lg border border-subtle bg-surface px-3.5 font-mono text-sm text-ink tabular-nums placeholder:text-muted/60 outline-none transition-colors duration-150 focus:border-accent focus:ring-2 focus:ring-accent/20"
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
                <Button type="submit" className="h-11 w-full text-sm">
                  <Camera className="h-4 w-4" />
                  <span>Open Camera</span>
                </Button>
              </div>
            </form>
          </Card>
        </>
      )}

      {/* ===================== STEP 2: WINDOWS 11 CAMERA STUDIO VIEWFINDER (PORTALED) ===================== */}
      {cameraOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[120] flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#0B0D11] text-white select-none lg:flex-row">
            {/* Main Dark Studio Viewport */}
            <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              {/* Top Windows-Style Translucent HUD Bar */}
              <div className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#11151D]/95 px-3 py-2.5 backdrop-blur-md sm:px-4">
                {/* Passenger Tag */}
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      cameraActive ? "bg-emerald-400" : "bg-amber-400"
                    }`}
                    aria-hidden="true"
                  />
                  <span className="max-w-[160px] truncate text-xs font-semibold text-white sm:max-w-xs">
                    {recordCode ? `${recordCode} · ` : ""}
                    {passengerName}
                  </span>
                  <span className="shrink-0 rounded-md bg-white/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-200 tabular-nums">
                    {passportNo}
                  </span>
                </div>

                {/* Aspect Ratio Pills + Timer + Mirror + Live Resolution */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <div
                    role="group"
                    aria-label="Capture frame aspect ratio"
                    className="inline-flex rounded-lg border border-white/15 bg-black/40 p-0.5"
                  >
                    {(["3:4", "4:3", "FULL"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setFrameMode(mode)}
                        className={`rounded-md px-2 py-1 text-[11px] font-bold tracking-wide transition-colors sm:px-2.5 ${
                          frameMode === mode
                            ? "bg-[#0047AB] text-white shadow-sm"
                            : "text-white/70 hover:text-white"
                        }`}
                      >
                        {mode === "FULL" ? "Full" : mode}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleCycleTimer}
                    title="Cycle countdown timer (Off / 2s / 5s)"
                    className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors ${
                      timerSec > 0
                        ? "border-sky-400/50 bg-[#0047AB] text-white"
                        : "border-white/15 bg-black/40 text-white/75 hover:text-white"
                    }`}
                  >
                    <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{timerSec === 0 ? "Off" : `${timerSec}s`}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMirrored((m) => !m)}
                    title="Toggle horizontal mirror"
                    className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors ${
                      mirrored
                        ? "border-sky-400/50 bg-sky-500/20 text-sky-200"
                        : "border-white/15 bg-black/40 text-white/75 hover:text-white"
                    }`}
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Mirror</span>
                  </button>

                  {streamMeta && streamMeta.width > 0 && (
                    <span className="hidden rounded-lg border border-white/10 bg-black/35 px-2 py-1 font-mono text-[11px] text-white/70 tabular-nums md:inline-block">
                      {streamMeta.width}×{streamMeta.height}
                    </span>
                  )}
                </div>
              </div>

              {/* Centered Pixel-Accurate WYSIWYG Capture Stage */}
              <div
                ref={stageRef}
                className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden p-3 sm:p-5"
              >
                {/* Mathematically Sized Exact Capture Box (100% WYSIWYG Match to Saved JPEG) */}
                <div
                  style={{
                    width: stageSize.w > 0 ? `${Math.floor(frameBoxW)}px` : "100%",
                    height: stageSize.h > 0 ? `${Math.floor(frameBoxH)}px` : "100%",
                  }}
                  className="relative flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-xl border border-white/25 bg-black shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_20px_50px_rgba(0,0,0,0.65)]"
                >
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    style={{
                      transform: `${mirrored ? "scaleX(-1) " : ""}scale(${digitalPreviewScale})`,
                    }}
                    className="h-full w-full object-cover transition-transform duration-150"
                  />

                  {/* Crisp White Framing Corner Brackets */}
                  <div className="pointer-events-none absolute inset-2.5" aria-hidden="true">
                    <span className="absolute left-0 top-0 h-5 w-5 border-l-2 border-t-2 border-white/85" />
                    <span className="absolute right-0 top-0 h-5 w-5 border-r-2 border-t-2 border-white/85" />
                    <span className="absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 border-white/85" />
                    <span className="absolute bottom-0 right-0 h-5 w-5 border-b-2 border-r-2 border-white/85" />
                  </div>

                  {/* Clean Rule-of-Thirds 3x3 Alignment Grid Inside Exact Capture Box */}
                  {gridOn && (
                    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                      <div className="absolute inset-y-0 left-1/3 border-l border-white/40" />
                      <div className="absolute inset-y-0 left-2/3 border-l border-white/40" />
                      <div className="absolute inset-x-0 top-1/3 border-t border-white/40" />
                      <div className="absolute inset-x-0 top-2/3 border-t border-white/40" />
                      <div className="absolute left-1/2 top-1/2 h-4 w-[1px] -translate-x-1/2 -translate-y-1/2 bg-white/55" />
                      <div className="absolute left-1/2 top-1/2 h-[1px] w-4 -translate-x-1/2 -translate-y-1/2 bg-white/55" />
                    </div>
                  )}

                  {/* Countdown Overlay */}
                  {countdown !== null && (
                    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/30 backdrop-blur-[1px]">
                      <span className="font-headline text-7xl text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.8)] tabular-nums">
                        {countdown}
                      </span>
                    </div>
                  )}

                  {/* Crisp Shutter Flash Pulse */}
                  {shutterFlash && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 z-30 bg-white/80"
                    />
                  )}

                  {/* Clean High-Contrast Error / No-Camera State Inside Viewfinder */}
                  {!cameraActive && err && (
                    <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0F172A]/95 p-5 text-center">
                      <div className="max-w-xs space-y-4">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-red-400/30 bg-red-500/15 text-red-300">
                          <Camera className="h-6 w-6" aria-hidden="true" />
                        </div>
                        <div className="space-y-1">
                          <div className="text-sm font-bold text-white">Camera Unavailable</div>
                          <p className="text-xs leading-relaxed text-slate-300">{err}</p>
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                          <button
                            type="button"
                            onClick={() => void startCamera()}
                            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#0047AB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#0A58CA]"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>Retry Camera</span>
                          </button>
                          <label className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/20">
                            <Upload className="h-3.5 w-3.5" />
                            <span>Upload Photo</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={handleFileFallback}
                            />
                          </label>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Floating Bottom Zoom Pill (Windows 11 Camera Style) */}
                {cameraActive && (
                  <div className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-[#11151D]/85 px-3 py-1.5 shadow-lg backdrop-blur-md">
                    <button
                      type="button"
                      aria-label="Zoom out"
                      onClick={() => void applyZoom(zoom - 0.15)}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="range"
                      aria-label="Camera Zoom"
                      min={hwZoomRange?.min ?? 1}
                      max={hwZoomRange?.max ?? 2}
                      step={hwZoomRange?.step ?? 0.05}
                      value={zoom}
                      onChange={(e) => void applyZoom(Number(e.target.value))}
                      className="h-1 w-24 cursor-pointer accent-[#1D6CE0] sm:w-32"
                    />
                    <button
                      type="button"
                      aria-label="Zoom in"
                      onClick={() => void applyZoom(zoom + 0.15)}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[34px] text-right font-mono text-[11px] font-semibold text-sky-200 tabular-nums">
                      {zoom.toFixed(1)}×
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Symmetric 5-Control Windows 11 Camera Rail (Right Vertical on Desktop / Centered Bottom Dock on Mobile) */}
            <div className="relative z-20 flex shrink-0 items-center justify-around gap-1 border-t border-white/10 bg-[#11151D] px-2 py-3 text-white lg:w-[116px] lg:flex-col lg:justify-center lg:gap-6 lg:border-l lg:border-t-0 lg:px-2 lg:py-6">
              <button
                type="button"
                onClick={handleExitCamera}
                className="flex min-w-[52px] flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                <span>{retakeId ? "Cancel" : "Back"}</span>
              </button>

              <button
                type="button"
                onClick={() => setGridOn((v) => !v)}
                className={`flex min-w-[52px] flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] font-semibold transition-colors ${
                  gridOn
                    ? "bg-[#0047AB] text-white shadow-sm"
                    : "text-white/80 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Grid3X3 className="h-5 w-5" aria-hidden="true" />
                <span>{gridOn ? "Grid ON" : "Grid"}</span>
              </button>

              {/* Windows 11 Tactile Double-Ring Camera Shutter Button */}
              <button
                type="button"
                aria-label="Take Photo"
                title="Take Photo (Space / Enter)"
                disabled={!cameraActive || countdown !== null}
                onClick={handleTriggerShutter}
                className="group flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-full border-[3.5px] border-white bg-white/10 shadow-[0_0_24px_rgba(255,255,255,0.18)] transition-transform duration-150 hover:scale-[1.04] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 lg:h-[74px] lg:w-[74px]"
              >
                <span className="flex h-[52px] w-[52px] items-center justify-center rounded-full bg-white text-[#0B0D11] transition-transform duration-150 group-active:scale-90 lg:h-[58px] lg:w-[58px]">
                  <Camera className="h-6 w-6 stroke-[2.2]" aria-hidden="true" />
                </span>
              </button>

              <button
                type="button"
                onClick={handleSwitchCamera}
                title={
                  videoDevices.length > 1
                    ? `Switch camera (${videoDevices.length} found)`
                    : "Flip front/rear camera"
                }
                className="flex min-w-[52px] flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white"
              >
                <RefreshCw className="h-5 w-5" aria-hidden="true" />
                <span>{videoDevices.length > 1 ? "Switch" : "Flip"}</span>
              </button>

              <label className="flex min-w-[52px] cursor-pointer flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white">
                <Upload className="h-5 w-5" aria-hidden="true" />
                <span>Upload</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFileFallback}
                />
              </label>
            </div>
          </div>,
          document.body
        )}

      {/* ===================== STEP 3: CAPTURED PHOTO PREVIEW ===================== */}
      {step === "CAMERA" && capturedBlob && previewUrl && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-headline text-[24px] leading-8 text-ink">Photo Preview</h1>
              {capturedDims && (
                <span className="rounded-full border border-subtle bg-surface px-2.5 py-0.5 font-mono text-xs font-medium text-muted tabular-nums">
                  {capturedDims.width}×{capturedDims.height} px
                </span>
              )}
            </div>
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
              <div className="flex items-center justify-center overflow-hidden rounded-xl border border-subtle bg-slate-950 p-2">
                <img
                  src={previewUrl}
                  alt="Captured Saudi Final preview"
                  className="max-h-[58vh] w-full object-contain"
                />
              </div>

              <div className="flex flex-col justify-between gap-5">
                <div className="space-y-2.5 rounded-xl border border-subtle bg-surface-alt p-4 text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">ID</span>
                    <strong className="font-mono font-semibold text-ink tabular-nums">
                      {recordCode || "—"}
                    </strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">Name</span>
                    <strong className="text-right font-bold text-ink">{passengerName}</strong>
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
                    className="h-11 w-full"
                  >
                    <Check className="h-4 w-4" />
                    <span>{saving ? "Saving..." : "Save Photo"}</span>
                  </Button>

                  <Button
                    type="button"
                    disabled={saving}
                    onClick={() => void saveRecord(true)}
                    className="h-11 w-full"
                  >
                    <Printer className="h-4 w-4" />
                    <span>Save &amp; Money Receipt (A5)</span>
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    disabled={saving}
                    onClick={handleRetake}
                    className="h-10 w-full border-danger/30 text-danger hover:border-danger hover:bg-danger hover:text-white"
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
