// Files and images (components.md 4.6): uploads in chunks to an in-memory backend with latency and
// 64 KiB chunks, so progress shows. "Drop the network" fails every chunk until unticked: the upload
// waits, asks the server what it holds, and the log shows only the missing chunks sent again.
import "../../src/components/file/ui-file.ts";
import "../../src/components/image/ui-image.ts";
import "../../src/components/camera/ui-camera.ts";
import { UiFormElement } from "../../src/components/form/ui-form.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { memoryUploads, withUploads } from "../../src/components/file/memory-uploads.ts";
import type { UiSchema } from "../../src/schema/types.ts";

export function render(frame: HTMLElement): void {
  const log = document.createElement("ol");
  log.className = "gallery-log";
  log.setAttribute("aria-label", "Requests");
  const db = new UiMemoryAdapter();
  let offline = false;
  const up = memoryUploads({
    latency: 120,
    chunkSize: 64 * 1024,
    onRequest: (c) => {
      const li = document.createElement("li");
      li.textContent = `${c.method} /${c.resource}${c.id ? `/${c.id}` : ""}`;
      log.append(li);
      while (log.children.length > 12) log.firstElementChild?.remove();
    },
  });
  const adapter = withUploads(db, {
    ...up,
    putChunk: (id: string, i: number, bytes: Blob, opts?: { signal?: AbortSignal }) => (offline ? Promise.reject(new TypeError("Failed to fetch")) : up.putChunk(id, i, bytes, opts)),
  });

  const h = document.createElement("h2");
  h.className = "gallery-subtitle";
  h.textContent = "Files and images in a form (ui-file, ui-image)";
  const drop = document.createElement("label");
  drop.className = "gallery-toggle";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.addEventListener("change", () => (offline = box.checked));
  drop.append(box, " Drop the network");
  const form = new UiFormElement();
  form.data = new UiDataClient(adapter);
  form.schema = {
    type: "object",
    required: ["contract"],
    properties: {
      contract: { title: "Signed contract", type: "object", widget: "file", "x-ui-options": { accept: ".pdf,image/*", maxSize: 5_000_000 }, description: "One PDF or image, up to 5 MB." },
      avatar: { title: "Profile picture", type: "object", widget: "image", "x-ui-options": { aspect: "1:1", maxWidth: 512, maxHeight: 512 }, description: "Square: crop and turn it, then it is sent at most 512 × 512." },
      photos: { title: "Shop photos", type: "array", items: { type: "object" }, widget: "image", maxItems: 6, "x-ui-options": { edit: false, maxWidth: 1600, maxHeight: 1600, quality: 0.8 }, description: "Sent as they are, downsized to 1600 px; paste a screenshot to add it." },
      attachments: { title: "Attachments", type: "array", items: { type: "object" }, widget: "file", maxItems: 3, "x-ui-options": { maxSize: 20_000_000 }, description: "Up to 3 files; drop, paste or choose. Save waits until every upload finishes." },
    },
  } as UiSchema;
  form.value = { attachments: [{ id: "f-demo", name: "price-list.csv", url: "data:text/csv,code%2Cprice%0AA-1%2C9.50", size: 24, type: "text/csv" }] };
  const out = document.createElement("output");
  out.className = "gallery-log";
  const show = (): void => void (out.textContent = JSON.stringify(form.value, null, 2));
  form.addEventListener("ui-change", show);
  show();
  frame.append(h, drop, form, out, log);

  // The camera asks for access only when "Start camera" is pressed.
  const h2 = document.createElement("h2");
  h2.className = "gallery-subtitle";
  h2.textContent = "Camera (ui-camera): a photo, a code";
  const photo = document.createElement("ui-camera");
  photo.id = "gallery-camera-photo";
  photo.setAttribute("mode", "photo");
  const scan = document.createElement("ui-camera");
  scan.id = "gallery-camera-scan";
  scan.setAttribute("mode", "scan");
  scan.setAttribute("formats", "qr_code,ean_13,code_128");
  const said = document.createElement("output");
  said.className = "gallery-log";
  said.textContent = "ui-capture and ui-scan show here.";
  photo.addEventListener("ui-capture", (e) => (said.textContent = `ui-capture: ${(e as CustomEvent<{ blob: Blob }>).detail.blob.size} bytes of JPEG`));
  scan.addEventListener("ui-scan", (e) => (said.textContent = `ui-scan: ${JSON.stringify((e as CustomEvent).detail)}`));
  frame.append(h2, photo, scan, said);
}
