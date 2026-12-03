"use client";

import { useState } from "react";
import { formatRupiah } from "@/lib/format";

type Props = {
  kode: string;
  total: number;
  sisa: number;
  deposit: number;
};

type Pesan = { ok: boolean; teks: string };

export default function BayarPanel({ kode, total, sisa, deposit }: Props) {
  const opsi = [
    { label: "Lunas", jumlah: sisa, ket: "Sisa tagihan ini" },
    { label: "2 periode", jumlah: sisa + total, ket: "Sisa tagihan + 1 periode berikutnya" },
    { label: "3 periode", jumlah: sisa + total * 2, ket: "Sisa tagihan + 2 periode berikutnya" },
  ];
  const [pilih, setPilih] = useState(0);
  const [bebas, setBebas] = useState("");
  const [sibuk, setSibuk] = useState<"bayar" | "cek" | null>(null);
  const [pesan, setPesan] = useState<Pesan | null>(null);

  const jumlahBebas = Math.round(Number(bebas));
  const jumlah =
    pilih === -1
      ? Number.isFinite(jumlahBebas) && jumlahBebas > 0
        ? jumlahBebas
        : 0
      : opsi[pilih].jumlah;
  const tidakValid = jumlah < 1000 || jumlah > 100_000_000;

  async function bayar() {
    if (tidakValid || sibuk) return;
    setSibuk("bayar");
    setPesan(null);
    try {
      const res = await fetch(`/api/tagihan/${kode}/bayar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jumlah }),
      });
      const j = (await res.json()) as { ok: boolean; pesan: string; url?: string };
      if (j.ok && j.url) {
        window.location.assign(j.url);
        return;
      }
      setPesan({ ok: false, teks: j.pesan ?? "Link pembayaran gagal dibuat." });
    } catch {
      setPesan({ ok: false, teks: "Gagal terhubung ke server. Periksa koneksi lalu coba lagi." });
    }
    setSibuk(null);
  }

  async function cekStatus() {
    if (sibuk) return;
    setSibuk("cek");
    setPesan(null);
    try {
      const res = await fetch(`/api/tagihan/${kode}/status`, { method: "POST" });
      const j = (await res.json()) as { ok: boolean; pesan: string; lunas?: boolean };
      setPesan({ ok: j.ok, teks: j.pesan ?? "Status pembayaran tidak terbaca." });
      if (j.ok && j.lunas) {
        setTimeout(() => window.location.reload(), 1200);
      }
    } catch {
      setPesan({ ok: false, teks: "Gagal terhubung ke server. Coba lagi sebentar." });
    }
    setSibuk(null);
  }

  return (
    <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/60 p-5">
      <p className="text-[11pt] font-bold text-emerald-900">Bayar sekarang juga</p>
      <p className="mt-0.5 text-[9.5pt] text-zinc-600">
        Pembayaran dapat dilakukan kapan saja — bahkan sebelum jatuh tempo atau untuk beberapa
        periode sekaligus. Anda diarahkan ke halaman pembayaran aman (QRIS, transfer bank,
        e-wallet).
      </p>

      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {opsi.map((o, i) => (
          <button
            key={o.label}
            type="button"
            onClick={() => setPilih(i)}
            aria-pressed={pilih === i}
            className={`rounded-lg border px-3 py-2.5 text-left transition ${
              pilih === i
                ? "border-emerald-600 bg-white shadow-sm ring-1 ring-emerald-600"
                : "border-zinc-300 bg-white/70 hover:border-emerald-400 hover:bg-white"
            }`}
          >
            <span className="block text-[9.5pt] font-semibold text-zinc-700">{o.label}</span>
            <span className="block font-bold text-emerald-800">{formatRupiah(o.jumlah)}</span>
            <span className="mt-0.5 block text-[8.5pt] leading-snug text-zinc-500">{o.ket}</span>
          </button>
        ))}
      </div>

      <div
        className={`mt-2 rounded-lg border px-3 py-2.5 transition ${
          pilih === -1
            ? "border-emerald-600 bg-white ring-1 ring-emerald-600"
            : "border-zinc-300 bg-white/70"
        }`}
      >
        <label
          htmlFor="jumlah-bebas"
          className="block cursor-pointer text-[9.5pt] font-semibold text-zinc-700"
          onClick={() => setPilih(-1)}
        >
          Nominal lain
        </label>
        <input
          id="jumlah-bebas"
          type="number"
          min={1000}
          step={1000}
          inputMode="numeric"
          placeholder={`mis. ${total * 2}`}
          value={bebas}
          onFocus={() => setPilih(-1)}
          onChange={(e) => {
            setPilih(-1);
            setBebas(e.target.value);
          }}
          className="mt-1 w-full max-w-[200px] rounded-md border border-zinc-300 px-2.5 py-1.5 text-[10.5pt] focus:border-emerald-600 focus:outline-none"
        />
        <p className="mt-1 text-[8.5pt] text-zinc-500">
          Kelebihan di atas sisa tagihan otomatis disimpan sebagai deposit dan dipakai untuk tagihan
          berikutnya.
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={bayar}
          disabled={tidakValid || sibuk !== null}
          className="rounded-lg bg-emerald-700 px-5 py-2.5 text-[10.5pt] font-semibold text-white shadow-sm transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:text-zinc-500 disabled:shadow-none"
        >
          {sibuk === "bayar"
            ? "Membuat link…"
            : jumlah > 0
              ? `Bayar ${formatRupiah(jumlah)}`
              : "Bayar"}
        </button>
        <button
          type="button"
          onClick={cekStatus}
          disabled={sibuk !== null}
          className="rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-[10pt] font-medium text-zinc-700 transition hover:border-zinc-500 disabled:opacity-60"
        >
          {sibuk === "cek" ? "Memeriksa…" : "Saya sudah membayar"}
        </button>
      </div>

      {deposit > 0 && (
        <p className="mt-3 text-[9.5pt] text-zinc-700">
          Saldo deposit Anda: <span className="font-semibold">{formatRupiah(deposit)}</span> — akan
          dipakai otomatis saat tagihan berikutnya terbit.
        </p>
      )}

      {pesan && (
        <p
          role="status"
          className={`mt-3 rounded-md border px-3 py-2 text-[9.5pt] ${
            pesan.ok
              ? "border-emerald-300 bg-white text-emerald-800"
              : "border-rose-300 bg-white text-rose-700"
          }`}
        >
          {pesan.teks}
        </p>
      )}
    </div>
  );
}
