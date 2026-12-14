// Baca teks struk di HP sendiri (tanpa mengirim foto ke layanan lain). Dimuat hanya saat dipakai.
import { createWorker } from "tesseract.js";
import { parseReceipt } from "../shared/parse";

async function prepare(file: File): Promise<HTMLCanvasElement> {
	const img = await createImageBitmap(file, { imageOrientation: "from-image" });
	const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.round(img.width * scale);
	canvas.height = Math.round(img.height * scale);
	const ctx = canvas.getContext("2d")!;
	ctx.filter = "grayscale(1) contrast(1.4)";
	ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
	img.close();
	return canvas;
}
export async function scanReceipt(file: File, onProgress?: (p: number) => void) {
	const worker = await createWorker("ind", 1, {
		workerPath: "/ocr/worker.min.js",
		corePath: "/ocr/",
		langPath: "/ocr/",
		workerBlobURL: false,
		logger: (m) => m.status === "recognizing text" && onProgress?.(m.progress),
	});
	try {
		const { data } = await worker.recognize(await prepare(file));
		return { ...parseReceipt(data.text), text: data.text };
	} finally {
		await worker.terminate();
	}
}
