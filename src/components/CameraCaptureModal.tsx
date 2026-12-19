import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Upload, X } from 'lucide-react';

interface CameraCaptureModalProps {
  isOpen: boolean;
  onCapture: (file: File) => void;
  onClose: () => void;
}

type CameraStatus = 'requesting' | 'streaming' | 'fallback';

async function acquireCameraStream(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
  } catch (firstErr) {
    if (
      firstErr instanceof DOMException &&
      (firstErr.name === 'NotAllowedError' ||
        firstErr.name === 'PermissionDeniedError' ||
        firstErr.name === 'SecurityError')
    ) {
      throw firstErr;
    }
    return navigator.mediaDevices.getUserMedia({
      video: true,
      audio: false,
    });
  }
}

function formatCameraError(err: unknown): string {
  if (err instanceof DOMException) {
    if (
      err.name === 'NotAllowedError' ||
      err.name === 'PermissionDeniedError' ||
      err.name === 'SecurityError'
    ) {
      return 'Camera access was denied. Allow permission in your browser settings or choose an image file instead.';
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return 'No camera was found on this device. Choose an image file from local storage instead.';
    }
    if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
      return 'The camera is currently busy in another app. Close it or choose an image file instead.';
    }
  }
  return 'Camera preview is unavailable here. Choose an image file from local storage instead.';
}

export function CameraCaptureModal({
  isOpen,
  onCapture,
  onClose,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement>(null);

  const [status, setStatus] = useState<CameraStatus>('requesting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleClose = useCallback(() => {
    stopStream();
    onClose();
  }, [stopStream, onClose]);

  useEffect(() => {
    if (!isOpen) {
      stopStream();
      return;
    }

    let cancelled = false;
    setStatus('requesting');
    setErrorMessage(null);
    setIsVideoReady(false);
    setIsCapturing(false);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setStatus('fallback');
      setErrorMessage(
        'Camera capture is not supported in this browser or context. Choose an image file instead.'
      );
      return;
    }

    void (async () => {
      try {
        const stream = await acquireCameraStream();
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
        setStatus('streaming');
      } catch (err) {
        if (cancelled) return;
        stopStream();
        setStatus('fallback');
        setErrorMessage(formatCameraError(err));
      }
    })();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [isOpen, stopStream]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (
      !video ||
      video.videoWidth === 0 ||
      video.videoHeight === 0 ||
      isCapturing
    ) {
      return;
    }

    setIsCapturing(true);
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      stopStream();
      setIsCapturing(false);
      setStatus('fallback');
      setErrorMessage(
        'Could not capture a frame from the camera. Choose an image file instead.'
      );
      return;
    }

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          stopStream();
          setIsCapturing(false);
          setStatus('fallback');
          setErrorMessage(
            'Could not encode captured photo. Choose an image file instead.'
          );
          return;
        }
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const file = new File([blob], `paper-capture-${stamp}.jpg`, {
          type: blob.type || 'image/jpeg',
          lastModified: Date.now(),
        });
        stopStream();
        setIsCapturing(false);
        onCapture(file);
        onClose();
      },
      'image/jpeg',
      0.92
    );
  };

  const handleFallbackFileChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      stopStream();
      onCapture(file);
      onClose();
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2.5 sm:p-4"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-modal-title"
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-white/[0.12] bg-[#0D0D0D] overflow-hidden flex flex-col max-h-[90dvh] sm:max-h-[90vh] shadow-[0_24px_64px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.06)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-white/[0.09] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.1] bg-[#111111] text-white shrink-0">
              <Camera className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <h2
                id="camera-modal-title"
                className="text-[14px] font-semibold tracking-[-0.01em] text-white"
              >
                Capture Paper Photo
              </h2>
              <p className="text-[12px] text-[#A1A1AA] truncate">
                Position the worksheet inside the frame and capture a clear shot.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close camera"
            className="rounded-md p-1 text-[#A1A1AA] hover:bg-white/[0.08] hover:text-white transition-colors duration-150"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Hidden fallback file input */}
        <input
          ref={fallbackInputRef}
          type="file"
          accept="image/*"
          onChange={handleFallbackFileChange}
          className="hidden"
          aria-hidden="true"
        />

        {/* Preview or Fallback Body */}
        <div className="relative flex-1 bg-[#050505] p-4 flex items-center justify-center min-h-[280px] overflow-hidden">
          {status !== 'fallback' ? (
            <div className="relative w-full flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={() => setIsVideoReady(true)}
                onCanPlay={() => setIsVideoReady(true)}
                className={`max-h-[58vh] w-full rounded-md border border-white/[0.12] bg-black object-contain transition-opacity duration-150 ${
                  status === 'streaming' && isVideoReady
                    ? 'opacity-100'
                    : 'opacity-0'
                }`}
              />

              {(status === 'requesting' || !isVideoReady) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-md border border-white/[0.12] bg-[#0D0D0D] px-4 text-center">
                  <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                  <p className="text-[12.5px] font-medium text-white">
                    Requesting camera access…
                  </p>
                  <p className="text-[11.5px] text-[#A1A1AA]">
                    Allow access in your browser prompt if asked.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="w-full max-w-md rounded-xl border border-white/[0.12] bg-[#0D0D0D] bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.035),transparent_70%)] p-6 text-center">
              <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.1] bg-[#111111] text-white">
                <Camera className="w-4 h-4" />
              </div>
              <p className="text-[13.5px] font-medium text-white">
                Camera unavailable
              </p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[#A1A1AA]">
                {errorMessage}
              </p>
              <button
                type="button"
                onClick={() => fallbackInputRef.current?.click()}
                className="mt-4 inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-white text-[#050505] hover:bg-[#E4E4E7] active:bg-[#D4D4D8] transition-all duration-150 text-[12px] font-medium"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Choose Image File</span>
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-white/[0.09] bg-[#0D0D0D] flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => fallbackInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-white/[0.12] bg-[#111111] text-[12px] font-medium text-[#E4E4E7] hover:bg-[#171717] hover:border-white/[0.2] hover:text-white transition-all duration-150"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Choose File</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="h-8 px-3 rounded-md border border-white/[0.12] bg-[#111111] text-[12px] font-medium text-[#E4E4E7] hover:bg-[#171717] hover:border-white/[0.2] hover:text-white transition-all duration-150"
            >
              Cancel
            </button>
            {status !== 'fallback' && (
              <button
                type="button"
                onClick={handleCaptureFrame}
                disabled={status !== 'streaming' || !isVideoReady || isCapturing}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-white text-[#050505] hover:bg-[#E4E4E7] active:bg-[#D4D4D8] disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-150 text-[12px] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{isCapturing ? 'Capturing…' : 'Capture Photo'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
