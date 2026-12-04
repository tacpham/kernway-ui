// ui-file: files checked, sent in chunks through the adapter, the form held while they go; a network
// drop resumes with only the missing chunks; a single file replaced; remove, cancel, retry.
import "../../src/components/file/ui-file.ts";
import "../../src/components/image/ui-image.ts";
import "../../src/components/form/ui-form.ts";
import { UiFormElement } from "../../src/components/form/ui-form.ts";
import type { UiFile } from "../../src/components/file/ui-file.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { memoryUploads, withUploads } from "../../src/components/file/memory-uploads.ts";
import type { UiFileRef } from "../../src/data/types.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 250; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

export const fileTests: [string, () => Promise<void>][] = [
  [
    "ui-file: limits checked, chunks with progress, the form held until done, a dropped network resumes with the missing chunks only, replace, cancel, remove",
    async () => {
      const db = new UiMemoryAdapter();
      let offline = false;
      const puts: number[] = [];
      const up = memoryUploads({ chunkSize: 4, latency: 15 });
      const adapter = withUploads(db, {
        ...up,
        putChunk: async (id: string, i: number, b: Blob, o?: { signal?: AbortSignal }) => {
          if (offline) throw new TypeError("Failed to fetch");
          puts.push(i);
          return up.putChunk(id, i, b, o);
        },
      });
      const form = new UiFormElement();
      form.lang = "en-US";
      form.data = new UiDataClient(adapter);
      form.schema = {
        type: "object",
        properties: {
          contract: { title: "Contract", type: "object", widget: "file", "x-ui-options": { accept: ".pdf,image/*", maxSize: 40 } },
          files: { title: "Files", type: "array", items: { type: "object" }, widget: "file", maxItems: 2 },
        },
      } as UiSchema;
      form.value = {};
      document.getElementById("stage")!.append(form);
      const value = (k: string): unknown => (form.value as Record<string, unknown>)[k];
      try {
        await until(() => form.querySelectorAll("ui-file").length === 2 && !!form.querySelector(".ui-file__choose")?.textContent, "the fields");
        const [one, many] = [...form.querySelectorAll<UiFile>("ui-file")] as [UiFile, UiFile];
        const rows = (f: UiFile): HTMLElement[] => [...f.querySelectorAll<HTMLElement>(".ui-file__item")];
        // Limits: a wrong type and a file too large are listed with the reason, never sent.
        one.add([new File(["x"], "notes.txt", { type: "text/plain" })]);
        if (rows(one)[0]?.dataset["uiState"] !== "rejected" || !rows(one)[0]!.textContent!.includes("not allowed")) throw new Error(`wrong type: ${rows(one)[0]?.textContent}`);
        one.add([new File(["x".repeat(50)], "big.pdf", { type: "application/pdf" })]);
        if (!rows(one)[0]!.textContent!.includes("Larger than")) throw new Error(`too large: ${rows(one)[0]?.textContent}`);
        if (puts.length) throw new Error("nothing is sent for a rejected file");
        // A good file: chunks, a progress bar, the form held until it is done.
        one.add([new File(["%PDF-1.4 a small pdf"], "deal.pdf", { type: "application/pdf" })]);
        if (!one.querySelector("progress")) throw new Error("a progress bar while sending");
        if (form.form.canSave.value) throw new Error("held while uploading");
        await until(() => (value("contract") as UiFileRef | undefined)?.name === "deal.pdf", `the contract stored: ${one.textContent}`).catch((e) => {
          throw new Error(`${(e as Error).message} / now: ${one.querySelector(".ui-file__list")!.textContent}`);
        });
        if (form.form.errors.value.some((e) => e.code === "x-ui-pending")) throw new Error("released when done");
        const ref = value("contract") as UiFileRef;
        if (ref.size !== 20 || !ref.url || !/^f\d+$/.test(ref.id)) throw new Error(`the ref: ${JSON.stringify(ref)}`);
        if (puts.length !== 5) throw new Error(`5 chunks of 4 bytes: ${puts}`);
        if (!(rows(one)[0]!.querySelector("a") as HTMLAnchorElement | null)?.href) throw new Error("a done file links to its url");
        if (one.querySelector(".ui-file__choose")!.textContent !== "Replace the file") throw new Error("one file: Replace");
        // Several: the network drops mid-way, then comes back; only the missing chunks go again.
        puts.length = 0;
        many.add([new File(["abcdefghijklmnopqrstuvwx"], "a.bin", { type: "application/octet-stream" })]);
        await until(() => puts.length >= 2, "the first chunks");
        offline = true;
        await new Promise((r) => setTimeout(r, 200));
        offline = false;
        await until(() => Array.isArray(value("files")) && (value("files") as unknown[]).length === 1, "a.bin stored after the drop");
        const sent = [...puts].sort((a, b) => a - b);
        if (new Set(sent).size !== 6 || sent.length !== 6) throw new Error(`each chunk sent once: ${sent}`);
        // Too many: maxItems 2.
        many.add([new File(["b"], "b.txt"), new File(["c"], "c.txt")]);
        await until(() => (value("files") as unknown[]).length === 2, "b.txt stored");
        const last = rows(many).at(-1)!;
        if (last.dataset["uiState"] !== "rejected" || !last.textContent!.includes("At most 2")) throw new Error(`too many: ${last.textContent}`);
        // Cancel one on its way, then remove a done one.
        offline = true;
        one.add([new File(["%PDF second"], "new.pdf", { type: "application/pdf" })]);
        await until(() => !!one.querySelector("progress"), "sending new.pdf");
        if (value("contract") !== undefined) throw new Error("replacing clears the old file");
        (rows(one)[0]!.querySelector(".ui-file__action") as HTMLButtonElement).click();
        offline = false;
        if (rows(one).length || form.form.errors.value.some((e) => e.code === "x-ui-pending")) throw new Error("cancelled and released");
        (rows(many)[0]!.querySelector(".ui-file__action") as HTMLButtonElement).click();
        if ((value("files") as UiFileRef[]).map((f) => f.name).join() !== "b.txt") throw new Error(`removed: ${JSON.stringify(value("files"))}`);
      } finally {
        form.remove();
      }
    },
  ],
];

/** A w × h PNG: left half red, right half blue. */
async function picture(w: number, h: number, name = "shot.png"): Promise<File> {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f00";
  g.fillRect(0, 0, w / 2, h);
  g.fillStyle = "#00f";
  g.fillRect(w / 2, 0, w / 2, h);
  const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/png"));
  return new File([blob], name, { type: "image/png", lastModified: 2 });
}

fileTests.push([
  "ui-image: the editor turns and crops (keyboard), the picture is downsized and sent; closing drops it; edit: false sends at once as JPEG",
  async () => {
    const db = new UiMemoryAdapter();
    const form = new UiFormElement();
    form.lang = "en-US";
    form.data = new UiDataClient(withUploads(db, memoryUploads({ chunkSize: 4096 })));
    form.schema = {
      type: "object",
      properties: {
        avatar: { title: "Avatar", type: "object", widget: "image", "x-ui-options": { aspect: "1:1", maxWidth: 50, maxHeight: 50 } },
        photos: { title: "Photos", type: "array", items: { type: "object" }, widget: "image", "x-ui-options": { edit: false, maxWidth: 100, format: "image/jpeg" } },
      },
    } as UiSchema;
    form.value = {};
    document.getElementById("stage")!.append(form);
    const value = (k: string): unknown => (form.value as Record<string, unknown>)[k];
    const size = async (url: string): Promise<{ w: number; h: number; left: number[] }> => {
      const bmp = await createImageBitmap(await (await fetch(url)).blob());
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d")!;
      g.drawImage(bmp, 0, 0);
      return { w: bmp.width, h: bmp.height, left: [...g.getImageData(1, Math.floor(bmp.height / 2), 1, 1).data.slice(0, 3)] };
    };
    try {
      await until(() => form.querySelectorAll("ui-image").length === 2, "the fields");
      const [avatar, photos] = [...form.querySelectorAll<UiFile>("ui-image")] as [UiFile, UiFile];
      // The editor: a 400 × 200 picture, a square crop in its middle.
      avatar.add([await picture(400, 200)]);
      await until(() => !!avatar.querySelector("dialog[open]"), "the editor opens");
      const dialog = avatar.querySelector("dialog")!;
      const frame = dialog.querySelector<HTMLElement>(".ui-image__crop")!;
      if (frame.style.width !== "50%" || frame.style.left !== "25%" || frame.getAttribute("aria-valuetext") !== "200 × 200") throw new Error(`a centred square: ${frame.style.cssText} ${frame.getAttribute("aria-valuetext")}`);
      if (document.activeElement !== frame) throw new Error("the frame takes focus");
      if (form.form.canSave.value) throw new Error("held while editing");
      // Move it fully left by keyboard: the crop is the red half.
      for (let i = 0; i < 20; i++) frame.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
      if ((frame.style.left as string) !== "0%") throw new Error(`moved to the edge: ${frame.style.left}`);
      // Shift+ArrowLeft shrinks it, keeping the square.
      frame.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", shiftKey: true, bubbles: true }));
      if (frame.getAttribute("aria-valuetext") !== "192 × 192") throw new Error(`resized: ${frame.getAttribute("aria-valuetext")}`);
      [...dialog.querySelectorAll("button")].find((b) => b.textContent === "Use the image")!.click();
      await until(() => !!(value("avatar") as UiFileRef | undefined)?.url, "the avatar stored");
      const a = value("avatar") as UiFileRef;
      const s = await size(a.url);
      if (s.w !== 50 || s.h !== 50 || a.type !== "image/png" || !a.name.endsWith(".png")) throw new Error(`downsized square PNG: ${s.w}×${s.h} ${a.type} ${a.name}`);
      if (s.left[0]! < 200 || s.left[2]! > 50) throw new Error(`the red half: ${s.left}`);
      if (!avatar.querySelector("img.ui-image__thumb")) throw new Error("a thumbnail in the row");
      // Turned a quarter: the picture is 200 × 400; closing the editor drops the file.
      avatar.add([await picture(400, 200, "two.png")]);
      await until(() => !!avatar.querySelector("dialog[open]"), "the editor again");
      const d2 = avatar.querySelector("dialog")!;
      [...d2.querySelectorAll("button")].find((b) => b.textContent === "Turn right")!.click();
      if (d2.querySelector(".ui-image__crop")!.getAttribute("aria-valuetext") !== "200 × 200" || d2.querySelector("canvas")!.height !== 400) throw new Error("turned: 200 wide, 400 high");
      d2.dispatchEvent(new Event("cancel", { cancelable: true }));
      await until(() => !avatar.querySelector(".ui-file__item") && !avatar.querySelector("dialog"), "dropped");
      if (form.form.errors.value.some((e) => e.code === "x-ui-pending")) throw new Error("released after closing");
      // edit: false: straight away, as JPEG, at most 100 wide.
      photos.add([await picture(400, 200, "wide.png")]);
      await until(() => Array.isArray(value("photos")), "the photo stored");
      const p = (value("photos") as UiFileRef[])[0]!;
      const ps = await size(p.url);
      if (ps.w !== 100 || ps.h !== 50 || p.type !== "image/jpeg" || p.name !== "wide.jpg") throw new Error(`JPEG at 100 wide: ${ps.w}×${ps.h} ${p.type} ${p.name}`);
    } finally {
      form.remove();
    }
  },
]);
