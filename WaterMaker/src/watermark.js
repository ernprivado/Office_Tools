// Watermark engine: works fully offline. Shared by the image path (canvas)
// and the PDF path (pdf-lib). The text is rendered once to a transparent PNG
// "stamp", so any language or emoji works in PDFs too.
(function () {
  "use strict";

  const OPACITY = { light: 0.12, mid: 0.25, heavy: 0.42 };
  const ANGLE = 45; // degrees, bottom-left to top-right
  const MAX_CANVAS_PIXELS = 16_000_000; // iOS Safari/WKWebView canvas limit is ~16.7M

  // Render the text once at high resolution onto a transparent canvas.
  function makeStamp(text, color) {
    let fontPx = 160;
    const font = (px) => `bold ${px}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
    const probe = document.createElement("canvas").getContext("2d");
    probe.font = font(fontPx);
    let w = probe.measureText(text).width;
    if (w > 4000) { fontPx = Math.floor(fontPx * 4000 / w); probe.font = font(fontPx); w = probe.measureText(text).width; }
    const pad = Math.ceil(fontPx * 0.15);
    const c = document.createElement("canvas");
    c.width = Math.ceil(w + pad * 2);
    c.height = Math.ceil(fontPx * 1.35);
    const ctx = c.getContext("2d");
    ctx.font = font(fontPx);
    ctx.fillStyle = color;
    ctx.textBaseline = "middle";
    ctx.fillText(text, pad, c.height / 2);
    return c;
  }

  // Where to put each copy of the stamp on a page of size W x H.
  // Returns centers in a y-up coordinate system plus the stamp size.
  function layout(W, H, stampAspect, mode, angle = ANGLE) {
    const minDim = Math.min(W, H);
    const diag = Math.hypot(W, H);
    const rad = (angle * Math.PI) / 180;
    let h, w;
    if (mode === "single") {
      // As large as possible while the rotated text stays inside 85% of the page.
      const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
      h = Math.min(
        (0.85 * W) / (stampAspect * c + s),
        (0.85 * H) / (stampAspect * s + c),
        minDim * 0.25
      );
      w = h * stampAspect;
      return { w, h, centers: [[W / 2, H / 2]] };
    }
    h = minDim / 11;
    w = h * stampAspect;
    if (w > diag * 0.6) { w = diag * 0.6; h = w / stampAspect; }
    const colStep = w + h * 1.6;
    const rowStep = h * 2.8;
    const reach = diag / 2 + w;
    const cx = W / 2, cy = H / 2;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const margin = w / 2 + h;
    const centers = [];
    let row = 0;
    for (let v = -reach; v <= reach; v += rowStep, row++) {
      const shift = row % 2 ? colStep / 2 : 0;
      for (let u = -reach - shift; u <= reach; u += colStep) {
        const x = cx + u * cos - v * sin;
        const y = cy + u * sin + v * cos;
        if (x > -margin && x < W + margin && y > -margin && y < H + margin) centers.push([x, y]);
      }
    }
    return { w, h, centers };
  }

  // Draw the watermark onto a 2D canvas context covering W x H.
  function drawOnCanvas(ctx, W, H, stamp, mode, opacityKey) {
    const { w, h, centers } = layout(W, H, stamp.width / stamp.height, mode);
    ctx.save();
    ctx.globalAlpha = OPACITY[opacityKey];
    for (const [x, y] of centers) {
      ctx.save();
      ctx.translate(x, H - y); // canvas is y-down
      ctx.rotate((-ANGLE * Math.PI) / 180);
      ctx.drawImage(stamp, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
    ctx.restore();
  }

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("This image format can't be opened on this device.")); };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode image."))), type, quality));
  }

  async function watermarkImage(file, opts) {
    const { img, url } = await loadImage(file);
    try {
      let W = img.naturalWidth, H = img.naturalHeight;
      let downscaled = false;
      if (W * H > MAX_CANVAS_PIXELS) {
        const s = Math.sqrt(MAX_CANVAS_PIXELS / (W * H));
        W = Math.floor(W * s); H = Math.floor(H * s); downscaled = true;
      }
      const canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, W, H);
      drawOnCanvas(ctx, W, H, makeStamp(opts.text, opts.color), opts.mode, opts.opacity);
      const isJpeg = /jpe?g/i.test(file.type) || /\.jpe?g$/i.test(file.name);
      const type = isJpeg ? "image/jpeg" : "image/png";
      const blob = await canvasToBlob(canvas, type, 0.92);
      return { bytes: new Uint8Array(await blob.arrayBuffer()), ext: isJpeg ? "jpg" : "png", downscaled };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function watermarkPdf(file, opts) {
    const { PDFDocument, degrees } = window.PDFLib;
    const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
    const stamp = makeStamp(opts.text, opts.color);
    const png = await doc.embedPng(new Uint8Array(await (await canvasToBlob(stamp, "image/png")).arrayBuffer()));
    const opacity = OPACITY[opts.opacity];
    const aspect = stamp.width / stamp.height;

    for (const page of doc.getPages()) {
      const box = page.getMediaBox(); // {x, y, width, height}
      const rot = ((page.getRotation().angle % 360) + 360) % 360;
      // Angle in page space so it looks 45° once the viewer applies /Rotate.
      const a = ANGLE + rot;
      const ar = (a * Math.PI) / 180;
      const { w, h, centers } = layout(box.width, box.height, aspect, opts.mode, a);
      for (const [cx, cy] of centers) {
        // pdf-lib rotates around the image's bottom-left corner; shift so it rotates around its center.
        const x = box.x + cx - ((w / 2) * Math.cos(ar) - (h / 2) * Math.sin(ar));
        const y = box.y + cy - ((w / 2) * Math.sin(ar) + (h / 2) * Math.cos(ar));
        page.drawImage(png, { x, y, width: w, height: h, rotate: degrees(a), opacity });
      }
    }
    return { bytes: await doc.save(), ext: "pdf", pages: doc.getPageCount() };
  }

  window.Watermark = { OPACITY, makeStamp, drawOnCanvas, loadImage, watermarkImage, watermarkPdf, MAX_CANVAS_PIXELS };
})();
