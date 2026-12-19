// Keep raw OCR text (including any personal data on bills) in the browser.
function oneNumber(text: string, pattern: RegExp, limit: number) {
  const values = new Set(
    Array.from(text.matchAll(pattern), (m) => Number(m[1])).filter(
      (v) => v > 0 && v <= limit,
    ),
  );
  return values.size === 1 ? [...values][0] : null;
}
export function readNumbers(text: string) {
  const inputs = text
    .split(/\r?\n/)
    .filter(
      (line) =>
        !/output|cooling|capacity|standby|ขาออก|ความเย็น|\d\s*[-~]\s*\d+\s*w\b/i.test(
          line,
        ),
    )
    .join("\n");
  const watt = oneNumber(
    inputs,
    /(?:^|[^\d.,\-])(\d{1,5}(?:\.\d+)?)\s*(?:w(?:atts?)?\b|วัตต์)/gi,
    25000,
  );
  const annual = oneNumber(
    text,
    /(?:^|[^\d.,])(\d{1,6}(?:\.\d+)?)\s*(?:kwh|หน่วย|กิโลวัตต์ชั่วโมง)\s*(?:\/|per|ต่อ)?\s*(?:year\b|annum\b|yr\b|ปี)/gi,
    100000,
  );
  const kinds = [
    [/\bfan\b|พัดลม/i, "พัดลม"],
    [/\brefrigerator\b|ตู้เย็น/i, "ตู้เย็น"],
    [/washing machine|เครื่องซักผ้า/i, "เครื่องซักผ้า"],
    [/air conditioner|เครื่องปรับอากาศ/i, "เครื่องปรับอากาศ"],
    [/\btelevision\b|โทรทัศน์/i, "โทรทัศน์"],
    [/microwave|ไมโครเวฟ/i, "ไมโครเวฟ"],
    [/rice cooker|หม้อหุงข้าว/i, "หม้อหุงข้าว"],
    [/electric kettle|กาต้มน้ำไฟฟ้า/i, "กาต้มน้ำไฟฟ้า"],
    [/led (lamp|bulb)|หลอด\s*LED/i, "หลอด LED"],
    [/water heater|เครื่องทำน้ำอุ่น/i, "เครื่องทำน้ำอุ่น"],
    [/air purifier|เครื่องฟอกอากาศ/i, "เครื่องฟอกอากาศ"],
  ] as const;
  const found = kinds.filter(([pattern]) => pattern.test(text));
  const model = text.match(
    /(?:\bmodel(?: no\.?)?|รุ่น)\s*[:#-]?\s*([A-Z0-9][A-Z0-9./_-]{2,79})/i,
  )?.[1];
  return {
    watt,
    annual,
    kind: found.length === 1 ? found[0][1] : undefined,
    model,
  };
}
export function billUnits(text: string) {
  return oneNumber(
    text,
    /(?:energy used|consumption|usage|จำนวนหน่วย(?:ที่?ใช้)?|หน่วยที่?ใช้|พลังงานไฟฟ้าที่?ใช้)\s*(?:\(\s*kwh\s*\))?\s*[:=]?\s*(\d{1,6}(?:\.\d+)?)(?![\d.,])\s*(?:kwh|หน่วย|$)/gim,
    1000000,
  );
}

// Tesseract puts a space between Thai letters, and with Thai loaded it reads
// the W in "55 W" or "kWh" as the look-alike พ.
export function cleanText(text: string) {
  return text
    .replace(/([ก-๙]) +(?=[ก-๙])/g, "$1")
    .replace(/\u0e4d\u0e32/g, "\u0e33") // two-part sara am
    .replace(/(\d\s*k?)พ(?![ก-๙.])/gi, "$1W");
}
type OcrWorker = Awaited<ReturnType<typeof import("tesseract.js").createWorker>>;

const MAX_OCR_DIM = 1600;
const OCR_TIMEOUT_MS = 45000;

let workerPromise: Promise<OcrWorker> | null = null;
let ocrQueue: Promise<unknown> = Promise.resolve();

async function prepareImageForOcr(file: File): Promise<Blob | File> {
  if (typeof document === "undefined") return file;
  let width = 0;
  let height = 0;
  let bitmap: ImageBitmap | null = null;
  let img: HTMLImageElement | null = null;
  let objectUrl: string | null = null;
  try {
    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
    } else {
      objectUrl = URL.createObjectURL(file);
      img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("image decode failed"));
        el.src = objectUrl!;
      });
      width = img.naturalWidth;
      height = img.naturalHeight;
    }
    const maxSide = Math.max(width, height);
    if (!maxSide || maxSide <= MAX_OCR_DIM) return file;
    const scale = MAX_OCR_DIM / maxSide;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (bitmap) ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    else if (img) ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.9),
    );
    return blob ?? file;
  } catch (err) {
    console.warn("[OCR] image downscale skipped:", err);
    return file;
  } finally {
    bitmap?.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

async function getWorker(): Promise<OcrWorker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker, OEM } = await import("tesseract.js");
      const base = location.origin + "/ocr/";
      return createWorker(["eng", "tha"], OEM.LSTM_ONLY, {
        workerPath: base + "worker.min.js",
        corePath: base + "core.wasm.js",
        langPath: base,
        errorHandler: (err) => console.warn("[OCR] worker error:", err),
      });
    })().catch((err) => {
      workerPromise = null;
      console.warn("[OCR] failed to initialize worker:", err);
      throw err;
    });
  }
  return workerPromise;
}

async function resetWorker(): Promise<void> {
  const pending = workerPromise;
  workerPromise = null;
  if (!pending) return;
  try {
    const worker = await pending;
    await worker.terminate();
  } catch {
    // Ignore errors when cleaning up a failed/timed-out worker
  }
}

async function runRecognize(file: File): Promise<string> {
  if (file.size > 8 * 1024 * 1024) throw Error("รูปเกิน 8 MB");
  const source = await prepareImageForOcr(file);
  let timer = 0;
  let timedOut = false;
  const slow = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => {
      timedOut = true;
      void resetWorker();
      reject(Error("อ่านภาพนานเกินไป"));
    }, OCR_TIMEOUT_MS);
  });
  try {
    const work = (async () => {
      const worker = await getWorker();
      const { data } = await worker.recognize(source);
      const text = cleanText(data.text);
      return data.confidence >= 55 ? text : "";
    })();
    return await Promise.race([work, slow]);
  } catch (err) {
    if (!timedOut) {
      console.warn("[OCR] recognition failed, resetting worker:", err);
      await resetWorker();
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// Callers treat a failure as "nothing read" and go on to the server or manual entry.
function recognize(file: File): Promise<string> {
  const job = ocrQueue.then(() => runRecognize(file));
  ocrQueue = job.catch(() => {});
  return job;
}
export const readLabel = async (file: File) =>
  readNumbers(await recognize(file));
export const readBill = async (file: File) => billUnits(await recognize(file));
