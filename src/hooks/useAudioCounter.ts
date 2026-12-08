import { useCallback, useEffect, useRef, useState } from 'react';

export interface AutoBlowEvent {
  id: number;
  depth: string;
  peak: number;
  timestamp: number;
}

interface UseAudioCounterOptions {
  armedDepth: string | null;
  sensitivity: number;
  cooldownMs: number;
  onBlowDetected: (depth: string, peak: number) => void;
}

export function useAudioCounter({
  armedDepth,
  sensitivity,
  cooldownMs,
  onBlowDetected,
}: UseAudioCounterOptions) {
  const [isListening, setIsListening] = useState(false);
  const [currentPeak, setCurrentPeak] = useState(0);
  const [statusText, setStatusText] = useState('按下開始監聽自動計數');
  const [recentEvents, setRecentEvents] = useState<AutoBlowEvent[]>([]);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const cooldownRef = useRef(false);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const armedDepthRef = useRef(armedDepth);
  const sensitivityRef = useRef(sensitivity);
  const cooldownMsRef = useRef(cooldownMs);
  const onBlowRef = useRef(onBlowDetected);

  useEffect(() => {
    armedDepthRef.current = armedDepth;
  }, [armedDepth]);

  useEffect(() => {
    sensitivityRef.current = sensitivity;
  }, [sensitivity]);

  useEffect(() => {
    cooldownMsRef.current = cooldownMs;
  }, [cooldownMs]);

  useEffect(() => {
    onBlowRef.current = onBlowDetected;
  }, [onBlowDetected]);

  const releaseWakeLock = useCallback(async () => {
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
      } catch {
        // Ignore
      }
      wakeLockRef.current = null;
      setWakeLockActive(false);
    }
  }, []);

  const requestWakeLock = useCallback(async () => {
    try {
      if ('wakeLock' in navigator) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
        setWakeLockActive(true);
      }
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const stopListening = useCallback(() => {
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    animFrameRef.current = null;
    if (micSourceRef.current) {
      try {
        micSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      micSourceRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close();
      } catch {
        // Ignore
      }
      audioCtxRef.current = null;
    }
    setIsListening(false);
    setCurrentPeak(0);
    setStatusText('已停止麥克風監聽');
    void releaseWakeLock();
  }, [releaseWakeLock]);

  const startListening = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          autoGainControl: false,
          noiseSuppression: false,
        },
        video: false,
      });

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.25;

      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 400;

      const source = ctx.createMediaStreamSource(stream);
      source.connect(filter);
      filter.connect(analyser);

      micStreamRef.current = stream;
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      micSourceRef.current = source;

      setIsListening(true);
      setStatusText('收音監聽中 400Hz 高通濾波');
      await requestWakeLock();

      const dataArr = new Float32Array(analyser.frequencyBinCount);
      const loop = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getFloatTimeDomainData(dataArr);
        let peak = 0;
        for (let i = 0; i < dataArr.length; i++) {
          const v = Math.abs(dataArr[i]);
          if (v > peak) peak = v;
        }
        const displayPeak = Math.min(10000, Math.round(peak * 5000));
        setCurrentPeak(displayPeak);

        const targetDepth = armedDepthRef.current;
        if (displayPeak > sensitivityRef.current && targetDepth && !cooldownRef.current) {
          cooldownRef.current = true;
          onBlowRef.current(targetDepth, displayPeak);
          setRecentEvents((prev) => [
            { id: Date.now() + Math.random(), depth: targetDepth, peak: displayPeak, timestamp: Date.now() },
            ...prev.slice(0, 4),
          ]);
          setStatusText(`觸發計數 ${targetDepth}m 峰值 ${displayPeak}`);
          window.setTimeout(() => {
            cooldownRef.current = false;
          }, cooldownMsRef.current);
        }
        animFrameRef.current = requestAnimationFrame(loop);
      };
      animFrameRef.current = requestAnimationFrame(loop);
    } catch {
      setIsListening(false);
      setStatusText('無法存取麥克風，請檢查瀏覽器權限');
    }
  }, [requestWakeLock]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      void startListening();
    }
  }, [isListening, startListening, stopListening]);

  const popLastEvent = useCallback((): AutoBlowEvent | null => {
    let popped: AutoBlowEvent | null = null;
    setRecentEvents((prev) => {
      if (!prev.length) return prev;
      popped = prev[0];
      return prev.slice(1);
    });
    return popped;
  }, []);

  useEffect(() => {
    return () => {
      stopListening();
    };
  }, [stopListening]);

  return {
    isListening,
    currentPeak,
    statusText,
    recentEvents,
    wakeLockActive,
    toggleListening,
    stopListening,
    popLastEvent,
  };
}
