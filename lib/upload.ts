import { readFileSync, unlinkSync } from "node:fs";
import path from "node:path";

export const UKURAN_MAKS = 2 * 1024 * 1024;

const MIME_GAMBAR = ["image/png", "image/jpeg", "image/webp"];

// Ketentuan nama berkas lama (masih dibaca agar nilai lama tetap tampil):
// <jenis>-<YYYYMMDD>-<kode unik 8 hex>.<ekstensi>
const POLA_NAMA = /^(logo|ttd|qris)-(\d{8})-([0-9a-f]{8})\.(png|jpg|webp)$/;
const POLA_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/;

// Base64 menambah ~4/3 ukuran berkas aslinya.
export const URL_GAMBAR_PANJANG_MAKS = Math.ceil(UKURAN_MAKS / 3) * 4 + 64;

export function dirUpload(): string {
  return process.env.UPLOAD_DIR || "./upload";
}

export function tipeMimeDariNama(nama: string): string {
  return nama.endsWith(".png")
    ? "image/png"
    : nama.endsWith(".webp")
      ? "image/webp"
      : "image/jpeg";
}

export function keDataUrl(buffer: Buffer, tipeMime: string): string | null {
  if (!MIME_GAMBAR.includes(tipeMime)) return null;
  return `data:${tipeMime};base64,${buffer.toString("base64")}`;
}

export function urlGambarValid(nilai: string): boolean {
  if (nilai === "" || nilai.startsWith("/api/berkas/")) return true;
  return nilai.length <= URL_GAMBAR_PANJANG_MAKS && POLA_DATA_URL.test(nilai);
}

export function bacaBerkas(nama: string): Buffer | null {
  if (!POLA_NAMA.test(nama)) return null;
  try {
    return readFileSync(path.join(dirUpload(), nama));
  } catch {
    return null;
  }
}

// Berkas lama di UPLOAD_DIR dipindah ke dalam basis data sebagai data URL.
export function berkasKeDataUrl(url: string): string | null {
  if (!url.startsWith("/api/berkas/")) return null;
  const nama = url.slice("/api/berkas/".length);
  const isi = bacaBerkas(nama);
  return isi ? keDataUrl(isi, tipeMimeDariNama(nama)) : null;
}

export function keArrayBuffer(buffer: Buffer): ArrayBuffer {
  const out = new ArrayBuffer(buffer.byteLength);
  new Uint8Array(out).set(buffer);
  return out;
}

export function hapusBerkasUrl(url: string | null | undefined): void {
  if (!url?.startsWith("/api/berkas/")) return;
  const nama = url.slice("/api/berkas/".length);
  if (!POLA_NAMA.test(nama)) return;
  try {
    unlinkSync(path.join(dirUpload(), nama));
  } catch {
    // berkas memang sudah tidak ada
  }
}
