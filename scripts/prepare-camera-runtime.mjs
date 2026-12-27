import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";

const resolve = createRequire(import.meta.url).resolve;
const output = new URL("../public/camera-model/wasm/", import.meta.url);
await mkdir(output, { recursive: true });
await Promise.all([
  "vision_wasm_internal.js",
  "vision_wasm_internal.wasm",
  "vision_wasm_module_internal.js",
  "vision_wasm_module_internal.wasm",
].map(asset => copyFile(resolve(`@mediapipe/tasks-vision/${asset}`), new URL(asset, output))));
