export function readNumbers(text: string) {
  const lines = text.split(/\r?\n/);
  function unique(pattern: RegExp, limit: number, exclude?: RegExp) {
    const values = new Set(
      lines
        .filter((line) => !exclude?.test(line))
        .flatMap((line) =>
          Array.from(line.matchAll(pattern), (m) => Number(m[1])),
        )
        .filter((v) => v > 0 && v <= limit),
    );
    return values.size === 1 ? [...values][0] : null;
  }
  const watt = unique(
    /(?:^|[^\d.,\-])(\d{1,5}(?:\.\d+)?)\s*w(?:atts?)?\b/gi,
    25000,
    /output|cooling|capacity|standby|\d\s*[-~]\s*\d/i,
  );
  const annual = unique(
    /(?:^|[^\d.,])(\d{1,6}(?:\.\d+)?)\s*kwh\s*(?:\/|per)?\s*(?:year|annum|yr)\b/gi,
    100000,
  );
  const kind = [
    ["fan", "พัดลม"],
    ["refrigerator", "ตู้เย็น"],
    ["washing machine", "เครื่องซักผ้า"],
    ["air conditioner", "เครื่องปรับอากาศ"],
    ["television", "โทรทัศน์"],
    ["microwave", "ไมโครเวฟ"],
    ["rice cooker", "หม้อหุงข้าว"],
    ["electric kettle", "กาต้มน้ำไฟฟ้า"],
  ].find(([key]) => new RegExp("\\b" + key + "\\b", "i").test(text))?.[1];
  return { watt, annual, kind };
}

export async function readLabel(file: File) {
  const { createWorker, OEM } = await import("tesseract.js");
  const base = location.origin + "/ocr/";
  const worker = await createWorker("eng", OEM.LSTM_ONLY, {
    workerPath: base + "worker.min.js",
    corePath: base + "core.wasm.js",
    langPath: base,
    errorHandler: () => {},
  });
  try {
    const { data } = await worker.recognize(file);
    return readNumbers(data.text);
  } finally {
    await worker.terminate();
  }
}
