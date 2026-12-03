"use client";

import { useState } from "react";
import { formatRupiah } from "@/lib/format";

type Props = {
  sisa: number;
  namaBank: string | null;
  noRekening: string | null;
  atasNamaRekening: string | null;
  qris: string | null;
  nomorWa: string | null;
  nomorInvoice: string;
  namaPelanggan: string;
  namaUsaha: string;
};

async function salinTeks(teks: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(teks);
    return true;
  } catch {
    // Halaman publik sering dibuka lewat HTTP biasa — clipboard API ditolak browser.
    const kotak = document.createElement("textarea");
    kotak.value = teks;
    kotak.setAttribute("readonly", "");
    kotak.style.position = "fixed";
    kotak.style.opacity = "0";
    document.body.appendChild(kotak);
    kotak.select();
    const sukses = document.execCommand("copy");
    document.body.removeChild(kotak);
    return sukses;
  }
}

export default function BayarManual({
  sisa,
  namaBank,
  noRekening,
  atasNamaRekening,
  qris,
  nomorWa,
  nomorInvoice,
  namaPelanggan,
  namaUsaha,
}: Props) {
  const [tersalin, setTersalin] = useState("");

  const nomorDigital = (nomorWa ?? "").replace(/\D/g, "").replace(/^0/, "62");
  const pesan = `Halo ${namaUsaha}, saya ${namaPelanggan} sudah membayar invoice ${nomorInvoice} sebesar ${formatRupiah(sisa)}. Mohon dicek dan dibuatkannya kwitansi. Terima kasih.`;
  const tautanWa = nomorDigital
    ? `https://wa.me/${nomorDigital}?text=${encodeURIComponent(pesan)}`
    : null;

  async function salin(label: string, teks: string) {
    const ok = await salinTeks(teks);
    setTersalin(ok ? label : `Gagal menyalin — silakan salin manual: ${teks}`);
  }

  return (
    <div className="mt-6 rounded-lg border-2 border-zinc-800 px-4 py-3 text-[10pt]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[11pt] font-bold">Bayar manual</p>
        <p className="text-[9.5pt] text-zinc-600">
          Nominal yang harus dibayar:{" "}
          <span className="text-base font-bold">{formatRupiah(sisa)}</span>
        </p>
      </div>

      {(namaBank || noRekening) && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-0">
            <p className="text-[8.5pt] font-semibold uppercase tracking-wide text-zinc-500">
              Transfer bank
            </p>
            <p className="font-semibold">
              {namaBank} {noRekening}
            </p>
            {atasNamaRekening && (
              <p className="text-[9pt] text-zinc-600">
                a.n. {atasNamaRekening}
              </p>
            )}
          </div>
          {noRekening && (
            <button
              type="button"
              onClick={() => salin("rekening", noRekening)}
              className="rounded-md border border-zinc-400 bg-white px-3 py-1.5 text-[9.5pt] font-medium transition hover:border-zinc-700 hover:bg-zinc-50"
            >
              Salin nomor rekening
            </button>
          )}
        </div>
      )}

      {qris && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div>
            <p className="text-[8.5pt] font-semibold uppercase tracking-wide text-zinc-500">
              Atau scan QRIS
            </p>
            <p className="text-[9pt] text-zinc-600">
              Aplikasi bank / e-wallet apa pun.
            </p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qris} alt="Kode QRIS" className="h-[26mm] w-[26mm] object-contain" />
        </div>
      )}

      <p className="mt-3 text-[9pt] text-zinc-600">
        Sebutkan nomor invoice <span className="font-semibold">{nomorInvoice}</span> pada bukti
        transfer, lalu konfirmasi ke kami agar kwitansi segera terbit.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {tautanWa ? (
          <a
            href={tautanWa}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md bg-emerald-700 px-4 py-2 text-[10pt] font-semibold text-white transition hover:bg-emerald-600"
          >
            Konfirmasi lewat WhatsApp
          </a>
        ) : (
          <button
            type="button"
            onClick={() => salin("pesan", pesan)}
            className="rounded-md bg-zinc-900 px-4 py-2 text-[10pt] font-semibold text-white transition hover:bg-zinc-700"
          >
            Salin pesan konfirmasi
          </button>
        )}
        {tautanWa && (
          <button
            type="button"
            onClick={() => salin("pesan", pesan)}
            className="rounded-md border border-zinc-400 bg-white px-3 py-2 text-[9.5pt] font-medium transition hover:border-zinc-700 hover:bg-zinc-50"
          >
            Salin pesan konfirmasi
          </button>
        )}
      </div>

      {tersalin && (
        <p role="status" className="mt-2 text-[9pt] font-medium text-emerald-700">
          {tersalin === "rekening"
            ? "Nomor rekening tersalin."
            : tersalin === "pesan"
              ? "Pesan konfirmasi tersalin — tempel di chat/WhatsApp kami."
              : tersalin}
        </p>
      )}
    </div>
  );
}
