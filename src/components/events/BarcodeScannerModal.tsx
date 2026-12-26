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
  lookupScannedParticipant,
  type BarcodeLookupResult,
} from "@/lib/attendance/barcode";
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

const SUPPORTED_FORMATS = [
  "code_128",
  "code_39",
  "code_93",
  "codabar",
  "ean_13",
  "ean_8",
  "itf",
  "upc_a",
  "upc_e",
  "qr_code",
];

function playTone(kind: "scan" | "confirm" | "error") {
  if (typeof window === "undefined") return;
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
  const manualInputRef = React.useRef<HTMLInputElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const lastScanRef = React.useRef<{ value: string; time: number }>({
    value: "",
    time: 0,
  });
  const verificationOpenRef = React.useRef(false);

  const [mounted, setMounted] = React.useState(false);
  const [cameraActive, setCameraActive] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [engineLabel, setEngineLabel] = React.useState<string>("");
  const [torchSupported, setTorchSupported] = React.useState(false);
  const [torchOn, setTorchOn] = React.useState(false);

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

  const handleRawScan = React.useCallback(
    (raw: string, bypassCooldown = false) => {
      if (!raw || !raw.trim()) return;
      const now = Date.now();
      if (
        !bypassCooldown &&
        raw === lastScanRef.current.value &&
        now - lastScanRef.current.time < 2500
      ) {
        return;
      }
      lastScanRef.current = { value: raw, time: now };
      setActionError(null);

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
    setTorchOn(false);
    setTorchSupported(false);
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

  // Manage camera scanning lifecycle (native BarcodeDetector -> @zxing/browser fallback)
  React.useEffect(() => {
    if (!open || !cameraActive) {
      stopCamera();
      return;
    }

    let cancelled = false;
    let rafId: number | null = null;
    let zxingControls: { stop: () => void } | null = null;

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
        const nativeCtor = (
          window as unknown as {
            BarcodeDetector?: NativeBarcodeDetectorCtor;
          }
        ).BarcodeDetector;

        if (nativeCtor) {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 1280 },
              height: { ideal: 720 },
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

          const track = stream.getVideoTracks()[0];
          const caps = track?.getCapabilities?.() as
            | { torch?: boolean }
            | undefined;
          setTorchSupported(Boolean(caps?.torch));
          setEngineLabel("Native scanner");

          const detector = new nativeCtor({ formats: SUPPORTED_FORMATS });
          let lastFrame = 0;

          const scanLoop = async (ts: number) => {
            if (cancelled) return;
            if (
              video &&
              video.readyState >= 2 &&
              !verificationOpenRef.current &&
              ts - lastFrame > 140
            ) {
              lastFrame = ts;
              try {
                const hits = await detector.detect(video);
                const firstValue = hits[0]?.rawValue;
                if (firstValue) {
                  handleRawScan(firstValue);
                }
              } catch {
                // Transient detection error; continue polling
              }
            }
            rafId = window.requestAnimationFrame((nextTs) => {
              void scanLoop(nextTs);
            });
          };
          rafId = window.requestAnimationFrame((ts) => {
            void scanLoop(ts);
          });
        } else {
          setEngineLabel("Universal scanner");
          const { BrowserMultiFormatReader } = await import("@zxing/browser");
          if (cancelled || !videoRef.current) return;
          const reader = new BrowserMultiFormatReader();
          const controls = await reader.decodeFromConstraints(
            {
              video: {
                facingMode: { ideal: "environment" },
              },
              audio: false,
            },
            videoRef.current,
            (result) => {
              if (cancelled || verificationOpenRef.current) return;
              const text = result?.getText?.();
              if (text) {
                handleRawScan(text);
              }
            }
          );
          if (cancelled) {
            controls.stop();
            return;
          }
          zxingControls = controls;
          const activeStream = videoRef.current?.srcObject as MediaStream | null;
          if (activeStream) {
            streamRef.current = activeStream;
            const track = activeStream.getVideoTracks()[0];
            const caps = track?.getCapabilities?.() as
              | { torch?: boolean }
              | undefined;
            setTorchSupported(Boolean(caps?.torch));
          }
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
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (zxingControls) zxingControls.stop();
      stopCamera();
    };
  }, [open, cameraActive, handleRawScan, stopCamera]);

  // Reset modal state on close
  React.useEffect(() => {
    if (!open) {
      setCameraActive(false);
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

  function handleManualSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!manualValue.trim()) return;
    handleRawScan(manualValue, true);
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
    setVerification(null);
    manualInputRef.current?.focus();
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
    setVerification(null);
    manualInputRef.current?.focus();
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
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[var(--backdrop-scrim)] backdrop-blur-sm overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="barcode-scanner-title"
    >
      <div
        style={originStyle}
        className="motion-origin w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-4 sm:p-5 space-y-4 shadow-2xl"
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
              Marking into <strong>{contextLabel}</strong> · Verify details before confirming.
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
              {/* Scanning reticle */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                <div className="w-full max-w-xs h-24 rounded-lg border-2 border-[var(--accent-primary)] shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] flex items-center justify-center">
                  <span className="h-0.5 w-[90%] bg-[var(--accent-primary)]/90 animate-pulse" />
                </div>
              </div>
              <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                <span className="rounded-full bg-black/70 px-2.5 py-1 caption-5 font-mono text-white">
                  {engineLabel || "Camera active"}
                </span>
                <div className="flex items-center gap-1.5">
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
                    Stop camera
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
              placeholder="USB scan or type Reg No & press Enter"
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
                  onClick={() => {
                    setVerification(null);
                    manualInputRef.current?.focus();
                  }}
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
                    onClick={() => {
                      setVerification(null);
                      manualInputRef.current?.focus();
                    }}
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
                    onClick={() => {
                      setVerification(null);
                      manualInputRef.current?.focus();
                    }}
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
