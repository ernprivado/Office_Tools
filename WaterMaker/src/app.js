(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const W = window.Watermark;

  const state = { file: null, kind: null, image: null, pdfInfo: null, mode: "tiled", opacity: "mid", color: "#808080" };

  // Segmented buttons
  for (const groupId of ["mode", "opacity", "color"]) {
    const group = $(groupId);
    group.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      group.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b === btn));
      state[groupId] = btn.dataset.value;
      renderPreview();
    });
  }

  $("text").addEventListener("input", () => { renderPreview(); updateSave(); });

  $("file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (state.image) URL.revokeObjectURL(state.image.url);
    Object.assign(state, { file: null, kind: null, image: null, pdfInfo: null });
    setStatus("");
    $("fileInfo").textContent = "";
    if (!file) { renderPreview(); updateSave(); return; }
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    try {
      if (isPdf) {
        const doc = await PDFLib.PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
        const p = doc.getPage(0);
        const { width, height } = p.getSize();
        const rot = p.getRotation().angle % 180 !== 0;
        state.pdfInfo = { pages: doc.getPageCount(), w: rot ? height : width, h: rot ? width : height };
        state.kind = "pdf";
        $("fileInfo").textContent = `${file.name} · PDF · ${state.pdfInfo.pages} page${state.pdfInfo.pages > 1 ? "s" : ""}`;
      } else {
        state.image = await W.loadImage(file);
        state.kind = "image";
        const { naturalWidth: w, naturalHeight: h } = state.image.img;
        $("fileInfo").textContent = `${file.name} · ${w} × ${h}`;
      }
      state.file = file;
    } catch (err) {
      setStatus(isPdf ? "Couldn't read this PDF (it may be damaged or password-protected)." : err.message, true);
    }
    renderPreview();
    updateSave();
  });

  function opts() {
    return { text: $("text").value.trim(), mode: state.mode, opacity: state.opacity, color: state.color };
  }

  function updateSave() {
    $("save").disabled = !(state.file && opts().text);
  }

  function renderPreview() {
    const canvas = $("preview");
    const ctx = canvas.getContext("2d");
    const o = opts();
    let w = 400, h = 300;
    if (state.kind === "image") { w = state.image.img.naturalWidth; h = state.image.img.naturalHeight; }
    if (state.kind === "pdf") { w = state.pdfInfo.w; h = state.pdfInfo.h; }
    const scale = 900 / Math.max(w, h);
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (state.kind === "image") {
      ctx.drawImage(state.image.img, 0, 0, canvas.width, canvas.height);
      $("previewNote").textContent = "";
    } else if (state.kind === "pdf") {
      // Simple stand-in for page content: grey text lines.
      ctx.fillStyle = "#e3e3e3";
      const m = canvas.width * 0.1;
      for (let y = m; y < canvas.height - m; y += canvas.height * 0.035) {
        ctx.fillRect(m, y, (canvas.width - 2 * m) * (0.6 + 0.4 * Math.abs(Math.sin(y))), canvas.height * 0.012);
      }
      $("previewNote").textContent = "— applied to every page";
    } else {
      $("previewNote").textContent = "— choose a file";
    }
    if (o.text) W.drawOnCanvas(ctx, canvas.width, canvas.height, W.makeStamp(o.text, o.color), o.mode, o.opacity);
  }

  function setStatus(msg, isError) {
    const el = $("status");
    el.textContent = msg;
    el.style.color = isError ? "#d32f2f" : "";
  }

  // Default save name: <original name>_<watermark text>.<ext>
  function outputName(ext) {
    const base = state.file.name.replace(/\.[^.]+$/, "");
    const tag = opts().text
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-") // characters not allowed in file names
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60)
      .replace(/[. ]+$/, ""); // Windows rejects trailing dots/spaces
    return tag ? `${base}_${tag}.${ext}` : `${base}.${ext}`;
  }

  async function saveBytes(bytes, name) {
    const tauri = window.__TAURI__;
    if (tauri && tauri.dialog && tauri.fs) {
      const ext = name.split(".").pop();
      const path = await tauri.dialog.save({
        defaultPath: name,
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
      });
      if (!path) return false; // user cancelled
      await tauri.fs.writeFile(path, bytes);
      return true;
    }
    // Plain browser fallback
    const url = URL.createObjectURL(new Blob([bytes]));
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  }

  $("save").addEventListener("click", async () => {
    const btn = $("save");
    btn.disabled = true;
    setStatus("Working…");
    try {
      const o = opts();
      const result = state.kind === "pdf" ? await W.watermarkPdf(state.file, o) : await W.watermarkImage(state.file, o);
      const saved = await saveBytes(result.bytes, outputName(result.ext));
      if (!saved) setStatus("Save cancelled.");
      else setStatus(`Saved ${outputName(result.ext)}` + (result.downscaled ? " (photo was resized to fit this device's limit)" : ""));
    } catch (err) {
      console.error(err);
      setStatus("Something went wrong: " + (err.message || err), true);
    } finally {
      updateSave();
    }
  });

  renderPreview();
})();
