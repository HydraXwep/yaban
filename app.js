// Yaban site: spotlight, gallery viewer and the ticket download.
// The Windows zip is served as parts (Cloudflare Pages allows 25 MiB per file);
// the page fetches them in order, joins them, checks SHA-256 and saves the zip.

// ------------------------------------------------------------- spotlight
document.querySelectorAll(".vitrine-glass, .case-glass").forEach((glass) => {
  glass.addEventListener("pointermove", (e) => {
    const r = glass.getBoundingClientRect();
    glass.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
    glass.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
  });
  glass.addEventListener("pointerleave", () => {
    glass.style.removeProperty("--mx");
    glass.style.removeProperty("--my");
  });
});

// ------------------------------------------------------------- gallery viewer
const viewer = document.querySelector(".viewer");
const frame = viewer.querySelector("[data-viewer-frame]");
document.querySelectorAll("[data-full]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const thumb = btn.querySelector("img");
    const img = new Image();
    img.src = btn.dataset.full;
    img.alt = thumb.alt;
    frame.replaceChildren(img);
    viewer.setAttribute("aria-label", thumb.alt);
    viewer.showModal();
  });
});
viewer.querySelector("[data-close]").addEventListener("click", () => viewer.close());
viewer.addEventListener("click", (e) => { if (e.target === viewer) viewer.close(); });

// ------------------------------------------------------------- download
const ticket = document.querySelector(".ticket");
const button = document.querySelector("[data-download]");
const label = document.querySelector("[data-download-label]");
const stubText = document.querySelector("[data-stub-text]");
const meter = document.querySelector("[data-meter]");
const sizeEl = document.querySelector("[data-size]");
const versionEl = document.querySelector("[data-version]");
const hashEl = document.querySelector("[data-hash]");
let manifest = null;

const mb = (n) => `${(n / 1048576).toLocaleString("tr-TR", { maximumFractionDigits: 0 })} MB`;

function setProgress(fraction, text) {
  const pct = Math.max(0, Math.min(100, Math.round(fraction * 100)));
  meter.style.setProperty("--p", `${pct}%`);
  meter.querySelector("span").style.width = `${pct}%`;
  meter.setAttribute("aria-valuenow", String(pct));
  if (text) stubText.textContent = text;
}

async function loadManifest() {
  try {
    const res = await fetch("download/manifest.json", { cache: "no-store" });
    if (!res.ok) throw new Error(res.status);
    manifest = await res.json();
    sizeEl.textContent = `${mb(manifest.size)} zip`;
    versionEl.textContent = manifest.version;
    hashEl.hidden = false;
    hashEl.textContent = `SHA-256: ${manifest.sha256}`;
  } catch {
    sizeEl.textContent = "yakında";
    stubText.textContent = "İndirme yakında açılıyor";
    button.disabled = true;
    label.textContent = "İndirme yakında";
  }
}

async function sha256Hex(blob) {
  const buf = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function download() {
  if (!manifest) return;
  button.disabled = true;
  ticket.classList.add("is-loading");
  label.textContent = "İniyor...";
  const chunks = [];
  let got = 0;
  try {
    for (const [i, part] of manifest.parts.entries()) {
      const res = await fetch(`download/${part.name}`);
      if (!res.ok || !res.body) throw new Error(`Parça ${i + 1} alınamadı (${res.status})`);
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.byteLength;
        setProgress(got / manifest.size, `Parça ${i + 1} / ${manifest.parts.length} · ${mb(got)} / ${mb(manifest.size)}`);
      }
    }
    const blob = new Blob(chunks, { type: "application/zip" });
    setProgress(1, "Dosya doğrulanıyor...");
    const hash = await sha256Hex(blob);
    if (hash !== manifest.sha256) {
      hashEl.classList.add("is-bad");
      hashEl.textContent = `Doğrulama başarısız. Beklenen ${manifest.sha256}, gelen ${hash}. Sayfayı yenileyip tekrar dene.`;
      throw new Error("Dosya bozuk indi, tekrar dene.");
    }
    hashEl.classList.add("is-ok");
    hashEl.textContent = `SHA-256 doğrulandı: ${hash}`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = manifest.file;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    ticket.classList.remove("is-loading");
    ticket.classList.add("is-done");
    stubText.textContent = `Koçan kesildi · ${manifest.file} indirildi`;
    label.textContent = "Tekrar indir";
  } catch (err) {
    ticket.classList.remove("is-loading");
    stubText.textContent = `İndirme yarıda kaldı: ${err.message}`;
    label.textContent = "Tekrar dene";
  } finally {
    button.disabled = false;
  }
}

button.addEventListener("click", download);
loadManifest();
