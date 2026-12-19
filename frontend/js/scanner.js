/**
 * AI Vision Scanner Camera Module (getUserMedia rear camera + torch + upload fallback)
 */
window.EcoScanner = (() => {
  let stream = null;
  let videoTrack = null;
  let torchOn = false;

  function supportsCamera() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  async function startCamera(videoEl) {
    stopCamera();
    if (!supportsCamera()) {
      throw new Error("อุปกรณ์หรือเบราว์เซอร์นี้ไม่รองรับการเปิดกล้องโดยตรง กรุณาใช้วิธีอัปโหลดรูปภาพแทน");
    }
    const constraints = {
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 960 },
      },
      audio: false,
    };
    stream = await navigator.mediaDevices.getUserMedia(constraints);
    videoEl.srcObject = stream;
    await videoEl.play();
    const tracks = stream.getVideoTracks();
    videoTrack = tracks && tracks[0] ? tracks[0] : null;
    torchOn = false;
    return {
      torchSupported: canToggleTorch(),
    };
  }

  function canToggleTorch() {
    if (!videoTrack || typeof videoTrack.getCapabilities !== "function") return false;
    try {
      const caps = videoTrack.getCapabilities();
      return !!caps.torch;
    } catch {
      return false;
    }
  }

  async function toggleTorch() {
    if (!canToggleTorch()) return false;
    torchOn = !torchOn;
    try {
      await videoTrack.applyConstraints({ advanced: [{ torch: torchOn }] });
      return torchOn;
    } catch {
      torchOn = false;
      return false;
    }
  }

  function captureFrameBlob(videoEl, maxWidth = 1024) {
    return new Promise((resolve, reject) => {
      if (!videoEl || !videoEl.videoWidth) {
        reject(new Error("กล้องยังไม่พร้อม กรุณารอสักครู่หรืออัปโหลดรูป"));
        return;
      }
      const scale = Math.min(1, maxWidth / videoEl.videoWidth);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(videoEl.videoWidth * scale);
      canvas.height = Math.round(videoEl.videoHeight * scale);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (!blob) reject(new Error("ไม่สามารถบันทึกภาพจากกล้องได้"));
          else resolve(new File([blob], `ecoquest-scan-${Date.now()}.jpg`, { type: "image/jpeg" }));
        },
        "image/jpeg",
        0.86
      );
    });
  }

  function stopCamera() {
    torchOn = false;
    if (stream) {
      stream.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      stream = null;
    }
    videoTrack = null;
  }

  return {
    supportsCamera,
    startCamera,
    canToggleTorch,
    toggleTorch,
    captureFrameBlob,
    stopCamera,
  };
})();
