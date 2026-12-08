"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const MAX_SECONDS = 15;
const MAX_BYTES = 3 * 1024 * 1024;
const VIDEO_BITS_PER_SECOND = 600000;

function pickMimeType() {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    return "";
  }

  const candidates = [
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];

  return (
    candidates.find((type) => MediaRecorder.isTypeSupported?.(type)) || ""
  );
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export default function useScreenRecorder({ onRecorded } = {}) {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const tickRef = useRef(null);
  const timeoutRef = useRef(null);
  const discardRef = useRef(false);
  const onRecordedRef = useRef(onRecorded);

  useEffect(() => {
    onRecordedRef.current = onRecorded;
  }, [onRecorded]);

  const cleanup = useCallback(() => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    streamRef.current?.getTracks?.().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
    chunksRef.current = [];
    setIsRecording(false);
    setElapsed(0);
  }, []);

  const stop = useCallback(
    (discard = false) => {
      discardRef.current = discard;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch (stopError) {
          console.warn("Fixea: no se pudo detener la grabación", stopError);
          cleanup();
        }
        return;
      }
      cleanup();
    },
    [cleanup],
  );

  const start = useCallback(async () => {
    if (isRecording) return;
    setError("");

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getDisplayMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError("Tu navegador no permite grabar la pantalla.");
      return;
    }

    const mimeType = pickMimeType();

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });

      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
      });

      streamRef.current = stream;
      recorderRef.current = recorder;
      chunksRef.current = [];
      discardRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const discard = discardRef.current;
        const chunks = chunksRef.current;
        cleanup();

        if (discard || chunks.length === 0) return;

        const blob = new Blob(chunks, {
          type: mimeType.split(";")[0] || "video/webm",
        });

        if (blob.size > MAX_BYTES) {
          setError(
            "La grabación superó los 3 MB. Probá con una toma más corta.",
          );
          return;
        }

        try {
          const dataUrl = await blobToDataUrl(blob);
          onRecordedRef.current?.(dataUrl, {
            mimeType: blob.type,
            size: blob.size,
            duration: MAX_SECONDS,
          });
        } catch (readError) {
          console.error("Fixea: no se pudo leer la grabación", readError);
          setError("No se pudo procesar la grabación.");
        }
      };

      stream.getVideoTracks().forEach((track) => {
        track.addEventListener("ended", () => stop(false), { once: true });
      });

      recorder.start(1000);
      setIsRecording(true);
      setElapsed(0);

      tickRef.current = setInterval(() => {
        setElapsed((current) => {
          const next = current + 1;
          if (next >= MAX_SECONDS) stop(false);
          return Math.min(next, MAX_SECONDS);
        });
      }, 1000);

      timeoutRef.current = setTimeout(() => stop(false), MAX_SECONDS * 1000);
    } catch (startError) {
      const name = startError?.name || "";
      if (name !== "NotAllowedError" && name !== "AbortError") {
        console.error("Fixea: no se pudo iniciar la grabación", startError);
        setError("No se pudo iniciar la grabación de pantalla.");
      }
      cleanup();
    }
  }, [cleanup, isRecording, stop]);

  useEffect(() => cleanup, [cleanup]);

  return {
    isRecording,
    elapsed,
    error,
    maxSeconds: MAX_SECONDS,
    start,
    stop,
    toggle: () => (isRecording ? stop(false) : start()),
  };
}
