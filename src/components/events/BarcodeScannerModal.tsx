"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  Barcode,
  Camera,
  CheckCircle,
  Flashlight,
  MagnifyingGlass,
  UsersThree,
  WarningCircle,
  X,
  XCircle,
} from "@phosphor-icons/react";
import type { EventMarkRow } from "@/lib/types/database";
import {
  createScanConsensusTracker,
  lookupScannedParticipant,
  type BarcodeLookupResult,
} from "@/lib/attendance/barcode";
import { normalizeRegNo } from "@/lib/validation/schemas";
import { formatYearOfStudy } from "@/lib/domain/departments";
import { formatDateTime } from "@/lib/utils/format";
import { useOriginStyle } from "@/lib/motion/origin";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";

interface DetectedBarcode {
  rawValue?: string;
}

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<DetectedBarcode[]>;
}

type NativeBarcodeDetectorCtor = new (options?: {
  formats?: string[];
}) => NativeBarcodeDetector;

// Focused high-reliability symbologies (drops ean_8/upc_e/itf/codabar that
// frequently misread partial Code 128/Code 39 bars as random short numbers).
const SUPPORTED_FORMATS = ["code_128", "code_39", "code_93", "qr_code"];

const SCAN_INTERVAL_MS = 260;
const POST_ACTION_SETTLE_MS = 900;
const SAME_CARD_COOLDOWN_MS = 3000;

function playTone(kind: "scan" | "confirm" | "error") {
  if (typeof window === "undefined") return;
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(
        kind === "confirm" ? [45, 30, 45] : kind === "error" ? [120, 60, 120] : 35
      );
    }
  } catch {
    // Ignore vibration restrictions
  }
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === "error" ? "sawtooth" : "sine";
    osc.frequency.value =
      kind === "confirm" ? 880 : kind === "error" ? 220 : 620;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (kind === "error" ? 0.18 : 0.09));
    osc.onended = () => {
      void ctx.close().catch(() => undefined);
    };
  } catch {
    // Ignore audio restrictions on silent/uninteracted devices
  }
}

/**
 * Crops the video frame to ONLY the central reticle band so stray barcodes,
 * neighboring IDs, or background text cannot trigger false scans.
 */
function cropVideoReticleToCanvas(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement
): boolean {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return false;

  const cropW = Math.round(vw * 0.84);
  const cropH = Math.round(vh * 0.34);
  const cropX = Math.round((vw - cropW) / 2);
  const cropY = Math.round((vh - cropH) / 2);

  if (canvas.width !== cropW || canvas.height !== cropH) {
    canvas.width = cropW;
    canvas.height = cropH;
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  return true;
}

export interface BarcodeScannerModalProps {
  open: boolean;
  contextLabel: string; // e.g. "Overall Attendance" or "Session 1"
  roster: readonly EventMarkRow[];
  isPresent: (row: EventMarkRow) => boolean;
  isTeamEvent: boolean;
  onClose: () => void;
  onConfirmPresent: (row: EventMarkRow) => Promise<{ ok: boolean; error?: string }>;
  onConfirmTeamPresent?: (
    teamName: string,
    absentMembers: EventMarkRow[]
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function BarcodeScannerModal({
  open,
  contextLabel,
  roster,
  isPresent,
  isTeamEvent,
  onClose,
  onConfirmPresent,
  onConfirmTeamPresent,
}: BarcodeScannerModalProps) {
  const originStyle = useOriginStyle(open);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const roiCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const manualInputRef = React.useRef<HTMLInputElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const lastAcceptedRef = React.useRef<{ value: string; time: number }>({
    value: "",
    time: 0,
  });
  const pauseUntilRef = React.useRef<number>(0);
  const verificationOpenRef = React.useRef(false);
  const consensusRef = React.useRef(
    createScanConsensusTracker({
      windowMs: 1600,
      rosterThreshold: 2,
      unknownThreshold: 3,
    })
  );

  const rosterRegNoSet = React.useMemo(
    () => new Set(roster.map((r) => normalizeRegNo(r.reg_no))),
    [roster]
  );

  const [mounted, setMounted] = React.useState(false);
  const [cameraActive, setCameraActive] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [engineLabel, setEngineLabel] = React.useState<string>("");
  const [torchSupported, setTorchSupported] = React.useState(false);
  const [torchOn, setTorchOn] = React.useState(false);
  const [zoomSupported, setZoomSupported] = React.useState(false);
  const [zoomRange, setZoomRange] = React.useState<{ min: number; max: number }>({
    min: 1,
    max: 1,
  });
  const [zoomLevel, setZoomLevel] = React.useState(1);
  const [scanProgress, setScanProgress] = React.useState<{
    regNo: string;
    hits: number;
    required: number;
  } | null>(null);

  const [manualValue, setManualValue] = React.useState("");
  const [verification, setVerification] =
    React.useState<BarcodeLookupResult | null>(null);
  const [actionBusy, setActionBusy] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [recentVerified, setRecentVerified] = React.useState<
    { regNo: string; name: string; label: string; at: string }[]
  >([]);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    verificationOpenRef.current = Boolean(verification);
  }, [verification]);

  const dismissVerification = React.useCallback(() => {
    consensusRef.current.reset();
    setScanProgress(null);
    setVerification(null);
    setActionError(null);
    pauseUntilRef.current = Date.now() + POST_ACTION_SETTLE_MS;
  }, []);

  const acceptScan = React.useCallback(
    (raw: string, bypassCooldown = false) => {
      if (!raw || !raw.trim()) return;
      const now = Date.now();
      if (
        !bypassCooldown &&
        raw === lastAcceptedRef.current.value &&
        now - lastAcceptedRef.current.time < SAME_CARD_COOLDOWN_MS
      ) {
        return;
      }
      lastAcceptedRef.current = { value: raw, time: now };
      setActionError(null);
      setScanProgress(null);

      const result = lookupScannedParticipant({
        rawValue: raw,
        roster,
        isPresent,
      });
      if (result.status === "empty") return;

      setVerification(result);
      if (result.status === "ready") {
        playTone("scan");
        navigator.vibrate?.(35);
      } else if (result.status === "already_present") {
        playTone("scan");
      } else {
        playTone("error");
        navigator.vibrate?.([60, 40, 60]);
      }
    },
    [roster, isPresent]
  );

  const handleCameraCandidate = React.useCallback(
    (raw: string) => {
      const now = Date.now();
      if (verificationOpenRef.current || now < pauseUntilRef.current) return;

      const check = consensusRef.current.push(raw, rosterRegNoSet, now);
      if (!check.regNo) return;

      if (check.accepted) {
        acceptScan(check.regNo);
      } else {
        setScanProgress({
          regNo: check.regNo,
          hits: check.hits,
          required: check.required,
        });
      }
    },
    [rosterRegNoSet, acceptScan]
  );

  // Stop camera helper
  const stopCamera = React.useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    consensusRef.current.reset();
    setScanProgress(null);
    setTorchOn(false);
    setTorchSupported(false);
    setZoomSupported(false);
    setZoomLevel(1);
  }, []);

  // Manage Escape key
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !actionBusy) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, actionBusy, onClose]);

  // Manage camera scanning lifecycle with HD autofocus, ROI crop & multi-frame consensus
  React.useEffect(() => {
    if (!open || !cameraActive) {
      stopCamera();
      return;
    }

    let cancelled = false;
    let timerId: number | null = null;

    async function configureTrackCapabilities(track: MediaStreamTrack | undefined) {
      if (!track) return;
      const caps = track.getCapabilities?.() as
        | {
            torch?: boolean;
            focusMode?: string[];
            zoom?: { min: number; max: number; step?: number };
          }
        | undefined;

      setTorchSupported(Boolean(caps?.torch));

      if (caps?.focusMode?.includes("continuous")) {
        try {
          await track.applyConstraints({
            advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet],
          });
        } catch {
          // Focus mode unsupported at runtime
        }
      }

      if (caps?.zoom && caps.zoom.max > caps.zoom.min) {
        const defaultZoom = Math.min(caps.zoom.max, Math.max(caps.zoom.min, 1.5));
        setZoomSupported(true);
        setZoomRange({ min: caps.zoom.min, max: caps.zoom.max });
        setZoomLevel(defaultZoom);
        try {
          await track.applyConstraints({
            advanced: [{ zoom: defaultZoom } as MediaTrackConstraintSet],
          });
        } catch {
          setZoomLevel(caps.zoom.min);
        }
      }
    }

    async function startCamera() {
      setCameraError(null);
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setCameraError(
          "Camera is not available on this device/browser. Use the USB / manual registration number input below."
        );
        setCameraActive(false);
        return;
      }

      try {
        // Request HD resolution + continuous autofocus for crisp 1D ID barcodes
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { min: 640, ideal: 1920 },
            height: { min: 480, ideal: 1080 },
          },
          audio: false,
        });
        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }
        await configureTrackCapabilities(stream.getVideoTracks()[0]);

        const roiCanvas =
          roiCanvasRef.current ?? document.createElement("canvas");
        roiCanvasRef.current = roiCanvas;

        const nativeCtor = (
          window as unknown as {
            BarcodeDetector?: NativeBarcodeDetectorCtor;
          }
        ).BarcodeDetector;

        if (nativeCtor) {
          setEngineLabel("HD Native");
          const detector = new nativeCtor({ formats: SUPPORTED_FORMATS });

          const loop = async () => {
            if (cancelled) return;
            if (
              video &&
              video.readyState >= 2 &&
              !verificationOpenRef.current &&
              Date.now() >= pauseUntilRef.current &&
              cropVideoReticleToCanvas(video, roiCanvas)
            ) {
              try {
                const hits = await detector.detect(roiCanvas);
                const firstValue = hits[0]?.rawValue;
                if (firstValue) {
                  handleCameraCandidate(firstValue);
                }
              } catch {
                // Transient detection error; continue polling
              }
            }
            if (!cancelled) {
              timerId = window.setTimeout(() => void loop(), SCAN_INTERVAL_MS);
            }
          };
          timerId = window.setTimeout(() => void loop(), 350);
        } else {
          setEngineLabel("HD Universal");
          const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] =
            await Promise.all([
              import("@zxing/browser"),
              import("@zxing/library"),
            ]);
          if (cancelled || !video) return;

          const hints = new Map();
          hints.set(DecodeHintType.POSSIBLE_FORMATS, [
            BarcodeFormat.CODE_128,
            BarcodeFormat.CODE_39,
            BarcodeFormat.CODE_93,
            BarcodeFormat.QR_CODE,
          ]);
          hints.set(DecodeHintType.TRY_HARDER, true);

          const reader = new BrowserMultiFormatReader(hints);

          const loop = async () => {
            if (cancelled) return;
            if (
              video.readyState >= 2 &&
              !verificationOpenRef.current &&
              Date.now() >= pauseUntilRef.current &&
              cropVideoReticleToCanvas(video, roiCanvas)
            ) {
              try {
                const result = reader.decodeFromCanvas(roiCanvas);
                const text = result?.getText?.();
                if (text) {
                  handleCameraCandidate(text);
                }
              } catch {
                // NotFoundException on empty/blurry frames — keep polling cleanly
              }
            }
            if (!cancelled) {
              timerId = window.setTimeout(() => void loop(), SCAN_INTERVAL_MS);
            }
          };
          timerId = window.setTimeout(() => void loop(), 350);
        }
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error && err.name === "NotAllowedError"
            ? "Camera permission denied. Allow camera access in your browser settings, or use the USB / manual input below."
            : "Could not start the camera. You can still scan with a USB reader or type the registration number below.";
        setCameraError(message);
        setCameraActive(false);
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      stopCamera();
    };
  }, [open, cameraActive, handleCameraCandidate, stopCamera]);

  // Reset modal state on close
  React.useEffect(() => {
    if (!open) {
      setCameraActive(false);
      consensusRef.current.reset();
      setScanProgress(null);
      setVerification(null);
      setActionError(null);
      setCameraError(null);
      setManualValue("");
    }
  }, [open]);

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // Device does not support toggling torch at runtime
    }
  }

  async function cycleZoom() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !zoomSupported) return;
    const next = zoomLevel >= 2 ? 1 : zoomLevel >= 1.4 ? Math.min(zoomRange.max, 2.2) : Math.min(zoomRange.max, 1.5);
    try {
      await track.applyConstraints({
        advanced: [{ zoom: next } as MediaTrackConstraintSet],
      });
      setZoomLevel(next);
    } catch {
      // Ignore unsupported zoom constraint
    }
  }

  function handleManualSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!manualValue.trim()) return;
    acceptScan(manualValue, true);
    setManualValue("");
  }

  async function handleConfirmSingle(row: EventMarkRow) {
    setActionBusy(true);
    setActionError(null);
    const res = await onConfirmPresent(row);
    setActionBusy(false);
    if (!res.ok) {
      playTone("error");
      setActionError(res.error ?? "Failed to mark attendance.");
      return;
    }
    playTone("confirm");
    navigator.vibrate?.(50);
    setRecentVerified((prev) =>
      [
        {
          regNo: row.reg_no,
          name: row.full_name,
          label: contextLabel,
          at: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
        ...prev.filter((i) => i.regNo !== row.reg_no),
      ].slice(0, 5)
    );
    dismissVerification();
  }

  async function handleConfirmTeam(
    teamName: string,
    absentMembers: EventMarkRow[]
  ) {
    if (!onConfirmTeamPresent || absentMembers.length === 0) return;
    setActionBusy(true);
    setActionError(null);
    const res = await onConfirmTeamPresent(teamName, absentMembers);
    setActionBusy(false);
    if (!res.ok) {
      playTone("error");
      setActionError(res.error ?? "Failed to mark team present.");
      return;
    }
    playTone("confirm");
    navigator.vibrate?.(50);
    setRecentVerified((prev) =>
      [
        {
          regNo: `${absentMembers.length} members`,
          name: `Team ${teamName}`,
          label: contextLabel,
          at: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
        ...prev,
      ].slice(0, 5)
    );
    dismissVerification();
  }

  if (!open || !mounted) return null;

  const readyAbsentTeammates =
    verification &&
    (verification.status === "ready" ||
      verification.status === "already_present")
      ? verification.teamMembers.filter((m) => !isPresent(m))
      : [];

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[var(--backdrop-scrim)] overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="barcode-scanner-title"
    >
      <div
        style={{ ...originStyle, boxShadow: "var(--shadow-menu)" }}
        className="motion-origin w-full max-w-lg max-h-[92vh] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-4 sm:p-5 space-y-4"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Barcode
                size={20}
                weight="bold"
                className="text-[var(--accent-text)]"
                aria-hidden="true"
              />
              <h2
                id="barcode-scanner-title"
                className="heading-6 text-[var(--text-primary)]"
              >
                Scan College ID Barcode
              </h2>
            </div>
            <p className="caption-4 text-[var(--text-secondary)]">
              Marking into <strong>{contextLabel}</strong> · Hold barcode inside the box until locked.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close barcode scanner"
            onClick={onClose}
            className="w-11 h-11 shrink-0 inline-flex items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] motion-squash"
          >
            <X size={18} weight="bold" aria-hidden="true" />
          </button>
        </div>

        {/* Camera controls */}
        <div className="space-y-2.5">
          {cameraActive ? (
            <div className="relative overflow-hidden rounded-xl border border-[var(--accent-border)] bg-black aspect-[16/10]">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              {/* Scanning reticle matching the exact cropped ROI (84% × 34%) */}
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <div className="w-[84%] h-[34%] rounded-lg border-2 border-[var(--accent-primary)] shadow-[0_0_0_9999px_rgba(0,0,0,0.58)] flex items-center justify-center">
                  <span className="h-0.5 w-[92%] bg-[var(--accent-primary)]/90 animate-pulse" />
                </div>
                {scanProgress ? (
                  <span className="mt-2 rounded-full bg-black/85 border border-[var(--accent-border)] px-3 py-1 caption-5 font-mono text-[var(--accent-text)]">
                    Hold steady… {scanProgress.regNo} ({scanProgress.hits}/{scanProgress.required})
                  </span>
                ) : (
                  <span className="mt-2 rounded-full bg-black/70 px-3 py-1 caption-5 text-white/85">
                    Align only the barcode inside the frame
                  </span>
                )}
              </div>
              <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                <span className="rounded-full bg-black/70 px-2.5 py-1 caption-5 font-mono text-white">
                  {engineLabel || "Camera active"}
                </span>
                <div className="flex items-center gap-1.5">
                  {zoomSupported ? (
                    <button
                      type="button"
                      onClick={() => void cycleZoom()}
                      aria-label="Cycle camera zoom"
                      className="h-9 px-2.5 inline-flex items-center justify-center rounded-full border border-white/25 bg-black/70 caption-5 font-mono text-white"
                    >
                      {zoomLevel.toFixed(1)}×
                    </button>
                  ) : null}
                  {torchSupported ? (
                    <button
                      type="button"
                      onClick={() => void toggleTorch()}
                      aria-label={torchOn ? "Turn off flashlight" : "Turn on flashlight"}
                      className={[
                        "h-9 w-9 inline-flex items-center justify-center rounded-full border text-white",
                        torchOn
                          ? "bg-[var(--accent-primary)] border-[var(--accent-border)] text-black"
                          : "bg-black/70 border-white/25",
                      ].join(" ")}
                    >
                      <Flashlight size={16} weight="bold" aria-hidden="true" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setCameraActive(false)}
                    className="rounded-full bg-black/70 border border-white/25 px-3 py-1.5 caption-5 font-medium text-white"
                  >
                    Stop
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="touch"
              onClick={() => setCameraActive(true)}
              className="w-full"
            >
              <Camera size={20} weight="bold" aria-hidden="true" />
              <span>Start camera barcode scan</span>
            </Button>
          )}

          {cameraError ? (
            <InlineAlert tone="warning" message={cameraError} />
          ) : null}
        </div>

        {/* USB / Bluetooth / Manual lookup */}
        <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
          <div className="relative flex-1">
            <MagnifyingGlass
              size={18}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <Input
              ref={manualInputRef}
              type="text"
              autoComplete="off"
              aria-label="Scan with USB reader or enter registration number"
              placeholder="USB scan or type Reg No…"
              value={manualValue}
              onChange={(e) => setManualValue(e.target.value)}
              className="pl-10 min-h-[46px] font-mono"
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            size="touch"
            disabled={!manualValue.trim()}
          >
            Verify
          </Button>
        </form>

        {/* Verification Card (ALWAYS requires manual confirmation — no auto-mark) */}
        {verification ? (
          <div className="av-enter">
            {verification.status === "not_found" ? (
              <div className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <XCircle
                    size={22}
                    weight="fill"
                    className="text-[var(--danger-text)] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-0.5">
                    <p className="title-4 text-[var(--danger-text)]">
                      Not registered for this event
                    </p>
                    <p className="body-6 text-[var(--text-primary)]">
                      <code className="font-mono font-semibold">
                        {verification.regNo}
                      </code>{" "}
                      was not found in this event&apos;s participant roster.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={dismissVerification}
                >
                  Scan next ID
                </Button>
              </div>
            ) : verification.status === "already_present" ? (
              <div className="rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <WarningCircle
                    size={22}
                    weight="fill"
                    className="text-[var(--warning-text)] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p className="title-4 text-[var(--warning-text)]">
                      Already marked present
                    </p>
                    <p className="body-4 text-[var(--text-primary)]">
                      {verification.row.full_name}{" "}
                      <span className="font-mono text-[var(--text-secondary)]">
                        ({verification.row.reg_no})
                      </span>
                    </p>
                    <p className="caption-4 text-[var(--text-secondary)]">
                      {verification.row.department}
                      {verification.row.year_of_study
                        ? ` · ${formatYearOfStudy(verification.row.year_of_study)}`
                        : ""}
                      {verification.row.marked_at
                        ? ` · Marked ${formatDateTime(verification.row.marked_at)}${verification.row.marked_by_name ? ` by ${verification.row.marked_by_name}` : ""}`
                        : ""}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {isTeamEvent &&
                  onConfirmTeamPresent &&
                  readyAbsentTeammates.length > 0 &&
                  verification.row.team_name ? (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      loading={actionBusy}
                      onClick={() =>
                        void handleConfirmTeam(
                          verification.row.team_name ?? "",
                          readyAbsentTeammates
                        )
                      }
                    >
                      <UsersThree size={16} weight="bold" aria-hidden="true" />
                      <span>
                        Mark {readyAbsentTeammates.length} remaining teammate(s)
                      </span>
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={dismissVerification}
                  >
                    Scan next ID
                  </Button>
                </div>
              </div>
            ) : verification.status === "ready" ? (
              <div className="rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <p className="caption-3 uppercase tracking-wide text-[var(--success-text)]">
                      Verify Participant
                    </p>
                    <p className="heading-6 text-[var(--text-primary)]">
                      {verification.row.full_name}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <span className="font-mono body-4 px-2 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                        {verification.row.reg_no}
                      </span>
                      <Badge tone="neutral">{verification.row.department}</Badge>
                      {verification.row.year_of_study ? (
                        <Badge tone="neutral">
                          {formatYearOfStudy(verification.row.year_of_study)}
                        </Badge>
                      ) : null}
                    </div>
                    {isTeamEvent && verification.row.team_name ? (
                      <p className="caption-3 text-[var(--text-secondary)] pt-1 flex items-center gap-1.5">
                        <UsersThree size={15} weight="bold" aria-hidden="true" />
                        <span>
                          {verification.row.team_name} ·{" "}
                          {verification.teamPresentCount}/
                          {verification.teamMembers.length} present
                        </span>
                      </p>
                    ) : null}
                  </div>
                </div>

                {actionError ? (
                  <InlineAlert tone="danger" message={actionError} />
                ) : null}

                <div className="flex flex-col sm:flex-row gap-2">
                  <Button
                    type="button"
                    variant="success"
                    size="touch"
                    loading={actionBusy}
                    onClick={() => void handleConfirmSingle(verification.row)}
                    className="flex-1"
                  >
                    <CheckCircle size={20} weight="fill" aria-hidden="true" />
                    <span>Confirm Present</span>
                  </Button>
                  {isTeamEvent &&
                  onConfirmTeamPresent &&
                  readyAbsentTeammates.length > 1 &&
                  verification.row.team_name ? (
                    <Button
                      type="button"
                      variant="primary"
                      size="touch"
                      loading={actionBusy}
                      onClick={() =>
                        void handleConfirmTeam(
                          verification.row.team_name ?? "",
                          readyAbsentTeammates
                        )
                      }
                      className="flex-1"
                    >
                      <UsersThree size={18} weight="bold" aria-hidden="true" />
                      <span>
                        Mark whole team ({readyAbsentTeammates.length})
                      </span>
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="secondary"
                    size="touch"
                    disabled={actionBusy}
                    onClick={dismissVerification}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Recent Scans */}
        {recentVerified.length > 0 ? (
          <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
            <p className="caption-4 text-[var(--text-muted)]">
              Recent confirmed scans
            </p>
            <div className="space-y-1.5">
              {recentVerified.map((item) => (
                <div
                  key={`${item.regNo}-${item.at}`}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] px-3 py-1.5 caption-3"
                >
                  <span className="truncate text-[var(--text-primary)]">
                    <span className="font-mono text-[var(--success-text)] mr-2">
                      {item.regNo}
                    </span>
                    {item.name}
                  </span>
                  <span className="caption-5 font-mono text-[var(--text-muted)] shrink-0">
                    {item.at}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
