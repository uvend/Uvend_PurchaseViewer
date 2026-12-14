"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { FieldShell } from "@/components/field/field-shell";
import { PhotoCapture } from "@/components/field/photo-capture";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Textarea } from "@/components/ui/textarea";
import { captureGps, type CapturedLocation } from "@/lib/location";
import { jobPhotoLabel, type JobPhotoKind } from "@/lib/job-photos";
import { formatSlot, kindLabel, personName, type JobKind } from "@/lib/job-schedule";
import { parseMeterNumber } from "@/lib/meter-number";

type JobNote = {
  id: string;
  text: string;
  source: string;
  latitude: number | null;
  longitude: number | null;
  locationStatus: string | null;
  createdAt: string;
  user: { name: string | null; username: string | null } | null;
};

type JobPhoto = {
  id: string;
  kind: JobPhotoKind;
  latitude: number;
  longitude: number;
  locationStatus: string;
  meterNumber: string | null;
  createdAt: string;
  imageUrl: string;
};

type JobDetail = {
  id: string;
  title: string;
  customerName: string;
  customerPhone: string | null;
  address: string;
  status: "TODO" | "ACTIVE" | "COMPLETE";
  kind: JobKind | null;
  meterNumber: string | null;
  secondMeterNumber: string | null;
  startsAt: string | null;
  endsAt: string | null;
  bufferMinutes: number;
  startedAt: string | null;
  completedAt: string | null;
  assignedUser: { name: string | null; username: string | null } | null;
  notes: JobNote[];
  photos: JobPhoto[];
};

function when(value: string) {
  return new Intl.DateTimeFormat("en-ZA", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function gpsText(photo: { latitude: number; longitude: number }) {
  return `${photo.latitude.toFixed(5)}, ${photo.longitude.toFixed(5)}`;
}

function readFileAsBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function readMeter(file: File) {
  const body = new FormData();
  body.set("file", file);

  try {
    const response = await fetch("/api/ocr", { method: "POST", body });
    const data = (await response.json()) as { text?: string };
    const text = response.ok && data.text ? data.text : "";
    return { text, meter: parseMeterNumber(text) };
  } catch {
    return { text: "", meter: "" };
  }
}

function SavedPhoto({ label, photo }: { label: string; photo: JobPhoto }) {
  return (
    <figure className="grid gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt={label} className="h-72 w-full rounded-xl border object-cover" src={photo.imageUrl} />
      <figcaption className="text-sm text-muted-foreground">
        {label} · {gpsText(photo)}
      </figcaption>
    </figure>
  );
}

export default function InstallationJobPage() {
  const params = useParams<{ id: string }>();
  const [job, setJob] = useState<JobDetail | null>(null);
  const [note, setNote] = useState("");
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [fromVoice, setFromVoice] = useState(false);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [readingMeter, setReadingMeter] = useState(false);
  const [startFile, setStartFile] = useState<File | null>(null);
  const [startPreview, setStartPreview] = useState<string | null>(null);
  const [startFix, setStartFix] = useState<CapturedLocation | null>(null);
  const [meterDraft, setMeterDraft] = useState("");
  const [ocrText, setOcrText] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const shotRef = useRef(0);
  const previewRef = useRef<string | null>(null);
  previewRef.current = startPreview;

  useEffect(() => {
    return () => {
      if (previewRef.current) {
        URL.revokeObjectURL(previewRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const response = await fetch(`/api/jobs/${params.id}`);

      if (!response.ok) {
        if (!cancelled) {
          setMessage("Could not load this job card.");
        }
        return;
      }

      const data = (await response.json()) as { job: JobDetail };

      if (!cancelled) {
        setJob(data.job);
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [params.id]);

  async function loadJob() {
    const response = await fetch(`/api/jobs/${params.id}`);

    if (!response.ok) {
      setMessage("Could not load this job card.");
      return;
    }

    const data = (await response.json()) as { job: JobDetail };
    setJob(data.job);
  }

  function clearStartDraft() {
    setStartPreview((current) => {
      if (current) {
        URL.revokeObjectURL(current);
      }
      return null;
    });
    setStartFile(null);
    setStartFix(null);
    setMeterDraft("");
    setOcrText("");
  }

  async function onStartShot(file: File) {
    const shot = shotRef.current + 1;
    shotRef.current = shot;
    setMessage("");
    setStartFix(null);
    setMeterDraft("");
    setOcrText("");
    setStartFile(file);
    setStartPreview((current) => {
      if (current) {
        URL.revokeObjectURL(current);
      }
      return URL.createObjectURL(file);
    });
    setReadingMeter(true);
    setPhotoBusy(true);

    try {
      const [fix, read] = await Promise.all([captureGps(), readMeter(file)]);

      if (shot !== shotRef.current) {
        return;
      }

      if (typeof fix.latitude !== "number" || typeof fix.longitude !== "number") {
        clearStartDraft();
        setMessage("Please Try Again");
        return;
      }

      setStartFix(fix);
      setMeterDraft(read.meter);
      setOcrText(read.text);
      setMessage(
        read.meter
          ? `Meter number read as ${read.meter}. Check it, then start the job.`
          : "The meter number was not read. Type it or take the photo again.",
      );
    } finally {
      if (shot === shotRef.current) {
        setReadingMeter(false);
        setPhotoBusy(false);
      }
    }
  }

  async function saveStart() {
    if (!startFile || typeof startFix?.latitude !== "number" || typeof startFix.longitude !== "number" || !meterDraft.trim()) {
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(`/api/jobs/${params.id}/photos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "START_METER",
          latitude: startFix.latitude,
          longitude: startFix.longitude,
          locationStatus: startFix.locationStatus,
          meterNumber: meterDraft.trim(),
          ocrText,
          image: {
            fileName: startFile.name || "start-meter.jpg",
            mimeType: startFile.type || "image/jpeg",
            base64: await readFileAsBase64(startFile),
          },
        }),
      });
      const data = (await response.json()) as { error?: string };

      if (!response.ok) {
        setMessage(data.error || "Could not start the job.");
        return;
      }

      clearStartDraft();
      await loadJob();
      setMessage("Job started.");
    } catch {
      setMessage("Could not start the job.");
    } finally {
      setSaving(false);
    }
  }

  async function onEndShot(kind: "END_METER" | "END_SITE", file: File) {
    setPhotoBusy(true);
    setMessage(kind === "END_METER" ? "Finding location for the new meter..." : "Finding location for the job site...");

    try {
      const fix = await captureGps();

      if (typeof fix.latitude !== "number" || typeof fix.longitude !== "number") {
        setMessage("Please Try Again");
        return;
      }

      const response = await fetch(`/api/jobs/${params.id}/photos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          latitude: fix.latitude,
          longitude: fix.longitude,
          locationStatus: fix.locationStatus,
          image: {
            fileName: file.name || `${kind.toLowerCase()}.jpg`,
            mimeType: file.type || "image/jpeg",
            base64: await readFileAsBase64(file),
          },
        }),
      });
      const data = (await response.json()) as { error?: string };

      if (!response.ok) {
        setMessage(data.error || "Could not save the photo.");
        return;
      }

      await loadJob();
      setMessage(kind === "END_METER" ? "New meter photo saved." : "Job site photo saved.");
    } catch {
      setMessage("Could not save the photo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function addNote(text: string, source: "voice" | "typed") {
    const location = await captureGps();
    const response = await fetch(`/api/jobs/${params.id}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        source,
        latitude: location.latitude,
        longitude: location.longitude,
        locationStatus: location.locationStatus,
      }),
    });

    if (!response.ok) {
      throw new Error("Could not save note");
    }

    setNote("");
    setFromVoice(false);
    await loadJob();
    setMessage(`Note saved. ${location.locationStatus}`);
  }

  async function submitTyped(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!note.trim()) {
      return;
    }

    setSaving(true);

    try {
      await addNote(note, fromVoice ? "voice" : "typed");
    } catch {
      setMessage("Could not save the note.");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    return () => {
      const recorder = recorderRef.current;

      if (recorder && recorder.state !== "inactive") {
        recorder.onstop = null;
        recorder.stop();
      }

      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setMessage("This phone cannot record a voice note. Type it instead.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: Blob[] = [];

      streamRef.current = stream;
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunks.push(event.data);
        }
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || "audio/webm" });
        void fillNoteFromSpeech(blob);
      };

      recorder.start();
      setRecording(true);
      setMessage("Recording. Tap stop when the note is finished.");
    } catch {
      setMessage("Allow the microphone, then try the voice note again.");
    }
  }

  function stopRecording() {
    const recorder = recorderRef.current;

    if (!recorder || recorder.state === "inactive") {
      setRecording(false);
      return;
    }

    setRecording(false);
    setTranscribing(true);
    setMessage("Turning the recording into text...");
    recorder.stop();
  }

  async function fillNoteFromSpeech(blob: Blob) {
    if (blob.size < 1000) {
      setTranscribing(false);
      setMessage("That recording was too short. Say the note again.");
      return;
    }

    const body = new FormData();
    const extension = blob.type.includes("mp4") ? "m4a" : "webm";
    body.set("file", new File([blob], `note.${extension}`, { type: blob.type || "audio/webm" }));

    try {
      const response = await fetch("/api/speech", { method: "POST", body });
      const data = (await response.json()) as { text?: string; error?: string };

      if (!response.ok || !data.text) {
        setMessage(data.error || "Could not turn that recording into text.");
        return;
      }

      const text = data.text;
      setNote((current) => (current.trim() ? `${current.trim()} ${text}` : text));
      setFromVoice(true);
      setMessage("The voice note is in the notes box. Check it, then add the note.");
    } catch {
      setMessage("Could not turn that recording into text.");
    } finally {
      setTranscribing(false);
    }
  }

  async function finishJob() {
    setSaving(true);

    try {
      const response = await fetch(`/api/jobs/${params.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETE" }),
      });
      const data = (await response.json()) as { error?: string };

      if (!response.ok) {
        setMessage(data.error || "Could not save the job.");
        return;
      }

      await loadJob();
      setMessage("Job marked done.");
    } catch {
      setMessage("Could not save the job.");
    } finally {
      setSaving(false);
    }
  }

  if (!job) {
    return (
      <FieldShell backHref="/installations" title="Job card">
        <p className="text-sm text-muted-foreground">{message || "Loading job card..."}</p>
      </FieldShell>
    );
  }

  const photos = job.photos ?? [];
  const startPhoto = photos.find((photo) => photo.kind === "START_METER") ?? null;
  const endMeter = photos.find((photo) => photo.kind === "END_METER") ?? null;
  const endSite = photos.find((photo) => photo.kind === "END_SITE") ?? null;
  const started = Boolean(startPhoto);
  const finished = job.status === "COMPLETE";
  const canStart =
    Boolean(startFile) &&
    typeof startFix?.latitude === "number" &&
    typeof startFix.longitude === "number" &&
    Boolean(meterDraft.trim()) &&
    !readingMeter &&
    !photoBusy &&
    !saving;

  return (
    <FieldShell backHref="/installations" subtitle={job.customerName} title={job.title}>
      <div className="grid gap-2 rounded-xl border bg-card p-4 text-sm">
        <p className="font-medium">{job.customerName}</p>
        <p className="text-muted-foreground">
          {kindLabel(job.kind)}
          {job.meterNumber ? ` · Meter ${job.meterNumber}` : ""}
          {job.secondMeterNumber ? ` · Second meter ${job.secondMeterNumber}` : ""}
        </p>
        {startPhoto?.meterNumber ? <p className="text-muted-foreground">Meter read {startPhoto.meterNumber}</p> : null}
        {job.startsAt && job.endsAt ? (
          <p className="text-muted-foreground">Expected {formatSlot(job.startsAt, job.endsAt)}</p>
        ) : null}
        {job.bufferMinutes ? <p className="text-muted-foreground">Travel buffer {job.bufferMinutes} min after the expected end</p> : null}
        {job.startedAt ? <p className="text-muted-foreground">Started {when(job.startedAt)}</p> : null}
        {job.completedAt ? <p className="text-muted-foreground">Finished {when(job.completedAt)}</p> : null}
        <p className="text-muted-foreground">Assigned to {personName(job.assignedUser) || "you"}</p>
        <p className="text-muted-foreground">{job.address}</p>
        {job.customerPhone ? <p className="text-muted-foreground">{job.customerPhone}</p> : null}
      </div>

      {message ? <Notice>{message}</Notice> : null}

      {!started && !finished ? (
        <div className="grid gap-3">
          <PhotoCapture
            busy={photoBusy || saving || readingMeter}
            heading="Start the job"
            helper="Photograph the meter. The app reads the meter number, then you can check it."
            imageUrl={startPreview}
            onCapture={(file) => void onStartShot(file)}
            openLabel="Start"
          />
          {typeof startFix?.latitude === "number" && typeof startFix.longitude === "number" ? (
            <div className="grid gap-2">
              <Label htmlFor="meter-read">Meter number</Label>
              <Input
                id="meter-read"
                onChange={(event) => setMeterDraft(event.target.value)}
                value={meterDraft}
              />
              <p className="text-sm text-muted-foreground">
                GPS {gpsText({ latitude: startFix.latitude, longitude: startFix.longitude })}
              </p>
            </div>
          ) : null}
          {readingMeter ? <p className="text-sm text-muted-foreground">Reading the meter number...</p> : null}
          {startPreview ? (
            <Button disabled={!canStart} onClick={() => void saveStart()} type="button">
              Start job
            </Button>
          ) : null}
        </div>
      ) : null}

      {startPhoto ? <SavedPhoto label={jobPhotoLabel.START_METER} photo={startPhoto} /> : null}

      {started || finished ? (
        <>
          <form className="grid gap-3" onSubmit={submitTyped}>
            <div className="grid gap-2">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="job-note">Notes</Label>
                <Button
                  disabled={saving || transcribing || photoBusy}
                  onClick={recording ? stopRecording : startRecording}
                  type="button"
                  variant="outline"
                >
                  {transcribing ? "Writing the note..." : recording ? "Stop and write the note" : "Record voice note"}
                </Button>
              </div>
              <Textarea
                id="job-note"
                onChange={(event) => setNote(event.target.value)}
                placeholder="What happened on site"
                rows={4}
                value={note}
              />
            </div>
            <Button disabled={saving || recording || transcribing || photoBusy || !note.trim()} type="submit" variant="secondary">
              Add note and recapture GPS
            </Button>
          </form>

          <div className="grid gap-2">
            {job.notes.map((entry) => (
              <article className="grid gap-1 rounded-xl border bg-card p-4 text-sm" key={entry.id}>
                <strong>{entry.source === "voice" ? "Voice" : entry.source === "comment" ? "Comment" : "Typed"}</strong>
                <p>{entry.text}</p>
                <p className="text-muted-foreground">
                  {entry.user?.name || entry.user?.username || "Staff"} · {when(entry.createdAt)}
                </p>
                <p className="text-muted-foreground">
                  {entry.latitude != null && entry.longitude != null
                    ? `${entry.latitude.toFixed(5)}, ${entry.longitude.toFixed(5)}`
                    : entry.locationStatus || "No GPS"}
                </p>
              </article>
            ))}
          </div>
        </>
      ) : null}

      {started && !finished ? (
        <div className="grid gap-6">
          <PhotoCapture
            busy={photoBusy || saving}
            detail={endMeter ? gpsText(endMeter) : null}
            heading="New meter"
            helper="Photograph the new meter before the job can finish."
            imageUrl={endMeter?.imageUrl}
            onCapture={(file) => void onEndShot("END_METER", file)}
            openLabel="Photograph the new meter"
          />
          <PhotoCapture
            busy={photoBusy || saving}
            detail={endSite ? gpsText(endSite) : null}
            heading="Job site"
            helper="Photograph the site so the office can see that the work is neat."
            imageUrl={endSite?.imageUrl}
            onCapture={(file) => void onEndShot("END_SITE", file)}
            openLabel="Photograph the job site"
          />
          <Button disabled={saving || photoBusy || !endMeter || !endSite} onClick={() => void finishJob()} type="button">
            Finish job
          </Button>
        </div>
      ) : null}

      {finished ? (
        <div className="grid gap-4">
          {endMeter ? <SavedPhoto label={jobPhotoLabel.END_METER} photo={endMeter} /> : null}
          {endSite ? <SavedPhoto label={jobPhotoLabel.END_SITE} photo={endSite} /> : null}
        </div>
      ) : null}
    </FieldShell>
  );
}
