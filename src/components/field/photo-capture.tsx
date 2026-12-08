"use client";

import { ChangeEvent, useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

async function shrinkPhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  const longest = Math.max(bitmap.width, bitmap.height);
  const scale = Math.min(1, 1024 / longest);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");

  if (!context) {
    bitmap.close();
    return file;
  }

  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.5));
  return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
}

export function PhotoCapture({
  busy = false,
  detail,
  heading,
  helper,
  imageUrl,
  locked = false,
  openLabel = "Open camera",
  onCapture,
}: {
  busy?: boolean;
  detail?: string | null;
  heading: string;
  helper: string;
  imageUrl?: string | null;
  locked?: boolean;
  openLabel?: string;
  onCapture?: (file: File) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraNote, setCameraNote] = useState("");

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOn(false);
  }

  useEffect(() => {
    const video = videoRef.current;
    const stream = streamRef.current;

    if (!cameraOn || !video || !stream) {
      return;
    }

    video.srcObject = stream;
    void video.play().catch(() => {
      setCameraNote("The camera did not start. Choose a photo instead.");
    });
  }, [cameraOn]);

  async function openCamera() {
    setCameraNote("");

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraNote("This device has no camera. Choose a photo instead.");
      return;
    }

    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 960, max: 1280 },
          height: { ideal: 720, max: 960 },
        },
      });
      streamRef.current = stream;
      setCameraOn(true);
    } catch {
      setCameraNote("Camera permission was denied. Choose a photo instead.");
    }
  }

  function takePhoto() {
    const video = videoRef.current;

    if (!video || !video.videoWidth) {
      setCameraNote("The camera is not ready yet.");
      return;
    }

    const longest = Math.max(video.videoWidth, video.videoHeight);
    const scale = Math.min(1, 1024 / longest);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext("2d");

    if (!context) {
      setCameraNote("Could not save that photo. Try again.");
      return;
    }

    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCameraNote("Could not save that photo. Try again.");
          return;
        }

        stopCamera();
        onCapture?.(new File([blob], "photo.jpg", { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.5,
    );
  }

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) {
      return;
    }

    stopCamera();

    try {
      onCapture?.(await shrinkPhoto(file));
    } catch {
      setCameraNote("Could not use that photo. Try the camera.");
    }
  }

  const showImage = Boolean(imageUrl) && !cameraOn;

  return (
    <section className="grid gap-3">
      <div>
        <h2 className="text-base font-semibold tracking-tight">{heading}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{helper}</p>
      </div>

      <video
        autoPlay
        className={cn(
          "w-full rounded-xl border bg-black object-cover",
          cameraOn ? "h-72" : "pointer-events-none absolute h-px w-px opacity-0",
        )}
        muted
        playsInline
        ref={videoRef}
      />
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img alt={heading} className="h-72 w-full rounded-xl border object-cover" src={imageUrl ?? undefined} />
      ) : cameraOn ? null : (
        <button
          className="flex min-h-72 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-muted/40 px-6 text-center text-sm"
          disabled={busy}
          onClick={() => void openCamera()}
          type="button"
        >
          <Camera className="size-5 text-muted-foreground" />
          <strong>{openLabel}</strong>
          <span className="text-muted-foreground">The camera is capped so the file stays small.</span>
        </button>
      )}

      {cameraNote ? <p className="text-sm text-destructive">{cameraNote}</p> : null}
      {detail && showImage ? <p className="text-sm text-muted-foreground">{detail}</p> : null}

      {locked ? null : (
        <div className={cn("grid gap-2", cameraOn || imageUrl ? "grid-cols-2" : "grid-cols-1")}>
          {cameraOn ? (
            <Button className="w-full" disabled={busy} onClick={takePhoto} type="button">
              Take photo
            </Button>
          ) : imageUrl ? (
            <Button className="w-full" disabled={busy} onClick={() => void openCamera()} type="button">
              Retake with camera
            </Button>
          ) : null}
          <Button asChild className="w-full" disabled={busy} type="button" variant="outline">
            <label>
              Choose photo
              <input accept="image/*" className="sr-only" disabled={busy} onChange={choosePhoto} type="file" />
            </label>
          </Button>
        </div>
      )}
      {cameraOn ? (
        <Button disabled={busy} onClick={stopCamera} type="button" variant="outline">
          Close camera
        </Button>
      ) : null}
    </section>
  );
}
