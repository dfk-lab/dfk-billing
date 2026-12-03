"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatRupiah, formatRpPendek } from "@/lib/format";

const inputCls = "masukan mt-1 w-full text-sm";
const labelCls = "label";
const btnPrimary = "tombol-utama";
const btnSekunder = "tombol-halus";

function hariIni() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

export default function PanelPembayaran({
  invoiceId,
  total,
  sisa,
  namaPemilik,
  depositSaldo,
  draft,
}: {
  invoiceId: number;
  total: number;
  sisa: number;
  namaPemilik: string;
  depositSaldo: number;
  draft: boolean;
}) {
  const router = useRouter();
  const [terbuka, setTerbuka] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);
  const [notifikasi, setNotifikasi] = useState<{
    jenis: "ok" | "gagal";
    teks: string;
  } | null>(null);
  const [form, setForm] = useState({
    jumlah: String(sisa > 0 ? sisa : 0),
    tanggal: hariIni(),
    metode: "TRANSFER",
    catatan: "",
    penerima: namaPemilik,
  });

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    setMenyimpan(true);
    const res = await fetch(`/api/invoice/${invoiceId}/pembayaran`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jumlah: Number(form.jumlah),
        tanggal: form.tanggal,
        metode: form.metode,
        catatan: form.catatan,
        penerima: form.penerima,
      }),
    });
    setMenyimpan(false);
    if (res.ok) {
      const data = (await res.json().catch(() => null)) as {
        kwitansi?: { nomor?: string };
        deposit?: number;
      } | null;
      const deposit = Number(data?.deposit ?? 0);
      setTerbuka(false);
      setNotifikasi({
        jenis: "ok",
        teks: data?.kwitansi?.nomor
          ? `Pembayaran tercatat. Kwitansi ${data.kwitansi.nomor} dibuat.` +
            (deposit > 0 ? ` Kelebihan ${formatRupiah(deposit)} masuk deposit.` : "")
          : `${formatRupiah(deposit)} dicatat sebagai deposit pelanggan.`,
      });
      router.refresh();
    } else {
      const data = await res.json().catch(() => null);
      setNotifikasi({
        jenis: "gagal",
        teks: data?.error ?? "Gagal mencatat pembayaran.",
      });
    }
  }

  const jumlahInput = Math.round(Number(form.jumlah));
  const sisaPositif = Math.max(sisa, 0);
  const lebih =
    draft || !Number.isFinite(jumlahInput) ? 0 : Math.max(jumlahInput - sisaPositif, 0);
  const opsiCepat = draft
    ? []
    : [
        { label: "Lunas", jumlah: sisaPositif },
        { label: "+1 periode", jumlah: sisaPositif + total },
        { label: "+2 periode", jumlah: sisaPositif + total * 2 },
      ].filter((o) => o.jumlah > 0);

  return (
    <>
      {notifikasi && (
        <div
          className={notifikasi.jenis === "ok" ? "notif-ok" : "notif-gagal"}
        >
          {notifikasi.teks}
        </div>
      )}
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Pembayaran</h2>
        <button
          onClick={() => {
            setForm((f) => ({ ...f, jumlah: String(sisa > 0 ? sisa : 0) }));
            setTerbuka(true);
          }}
          className="tombol-mini"
        >
          + Catat pembayaran
        </button>
      </div>

      {terbuka && (
        <div className="modal-overlay">
          <div className="modal-kaca max-h-[90vh] w-full max-w-md overflow-y-auto p-6">
            <h3 className="text-base font-semibold text-slate-100">Catat pembayaran</h3>
            <form onSubmit={simpan} className="mt-4 space-y-4">
              <div>
                <label className={labelCls} htmlFor="f-jumlah">
                  Jumlah (Rp) *
                </label>
                <input
                  id="f-jumlah"
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={form.jumlah}
                  onChange={(e) => setForm({ ...form, jumlah: e.target.value })}
                  className={inputCls}
                />
                {opsiCepat.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {opsiCepat.map((o) => (
                      <button
                        key={o.label}
                        type="button"
                        onClick={() => setForm({ ...form, jumlah: String(o.jumlah) })}
                        className="tombol-mini"
                      >
                        {o.label} · {formatRpPendek(o.jumlah)}
                      </button>
                    ))}
                  </div>
                )}
                <p className="mt-1 text-xs text-slate-500">
                  {sisa > 0 ? `Sisa tagihan ${formatRupiah(sisa)}. ` : ""}
                  Pembayaran bisa kapan saja, termasuk jauh sebelum jatuh tempo.
                  {depositSaldo > 0 ? ` Deposit tersedia ${formatRupiah(depositSaldo)}.` : ""}
                </p>
                {lebih > 0 && (
                  <p className="mt-1 text-xs text-cyan-300">
                    {formatRupiah(lebih)} menjadi deposit pelanggan dan otomatis dipakai untuk
                    tagihan berikutnya.
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelCls} htmlFor="f-tanggal">
                    Tanggal
                  </label>
                  <input
                    id="f-tanggal"
                    type="date"
                    value={form.tanggal}
                    onChange={(e) => setForm({ ...form, tanggal: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="f-metode">
                    Metode
                  </label>
                  <select
                    id="f-metode"
                    value={form.metode}
                    onChange={(e) => setForm({ ...form, metode: e.target.value })}
                    className={inputCls}
                  >
                    <option value="TUNAI">Tunai</option>
                    <option value="TRANSFER">Transfer bank</option>
                    <option value="QRIS">QRIS</option>
                    <option value="LAINNYA">Lainnya</option>
                  </select>
                </div>
              </div>
              <div>
                <label className={labelCls} htmlFor="f-penerima">
                  Penerima (untuk kwitansi)
                </label>
                <input
                  id="f-penerima"
                  type="text"
                  placeholder="Nama penerima pembayaran"
                  value={form.penerima}
                  onChange={(e) => setForm({ ...form, penerima: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls} htmlFor="f-catatan">
                  Catatan
                </label>
                <textarea
                  id="f-catatan"
                  rows={2}
                  value={form.catatan}
                  onChange={(e) => setForm({ ...form, catatan: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setTerbuka(false)}
                  className={btnSekunder}
                >
                  Batal
                </button>
                <button type="submit" disabled={menyimpan} className={btnPrimary}>
                  {menyimpan ? "Menyimpan…" : "Simpan pembayaran"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export function HapusPembayaran({
  id,
  jumlah,
}: {
  id: number;
  jumlah: number;
}) {
  const router = useRouter();

  async function hapus() {
    if (!window.confirm(`Hapus pembayaran ${formatRupiah(jumlah)}? Kwitansinya juga terhapus.`))
      return;
    const res = await fetch(`/api/pembayaran/${id}`, { method: "DELETE" });
    if (res.ok) {
      router.refresh();
    } else {
      const data = await res.json().catch(() => null);
      window.alert(data?.error ?? "Gagal menghapus pembayaran.");
    }
  }

  return (
    <button
      onClick={hapus}
      title="Hapus pembayaran"
      className="tombol-bahaya"
    >
      Hapus
    </button>
  );
}
