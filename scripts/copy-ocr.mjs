// Menyalin mesin baca struk (Tesseract) ke public/ocr supaya dilayani dari domain sendiri, bukan CDN.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
mkdirSync("public/ocr", { recursive: true });
const files = [
	["node_modules/tesseract.js/dist/worker.min.js", "worker.min.js"],
	["node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js", "tesseract-core-lstm.wasm.js"],
	["node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js"],
	["node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"],
	["node_modules/@tesseract.js-data/ind/4.0.0_best_int/ind.traineddata.gz", "ind.traineddata.gz"],
];
for (const [from, to] of files) if (!existsSync(`public/ocr/${to}`)) copyFileSync(from, `public/ocr/${to}`);
