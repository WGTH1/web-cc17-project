import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public/ocr", { recursive: true });
for (const [src, dest] of [
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  ["tesseract.js-core/tesseract-core-lstm.wasm.js", "core.wasm.js"],
  [
    "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
    "eng.traineddata.gz",
  ],
  ["@tesseract.js-data/tha/4.0.0_best_int/tha.traineddata.gz","tha.traineddata.gz"],
  ["tesseract.js-core/LICENSE", "LICENSE-core.txt"],
  ["tesseract.js/LICENSE.md", "LICENSE-worker.txt"],
])
  copyFileSync("node_modules/" + src, "public/ocr/" + dest);
