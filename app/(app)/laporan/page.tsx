import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  formatRupiah,
  formatRpPendek,
  formatTanggal,
  sisaHari,
  NAMA_BULAN_PENDEK,
  hitungTotal,
} from "@/lib/format";
import CadanganKontrol from "./CadanganKontrol";

export const instant = false;

const BUKET = [
  { label: "Belum jatuh tempo", mulai: 0, akhir: Infinity, cls: "bg-white/10 text-slate-200" },
  { label: "Terlambat 1–30 hari", mulai: -30, akhir: -1, cls: "bg-amber-500/10 text-amber-300" },
  { label: "Terlambat 31–60 hari", mulai: -60, akhir: -31, cls: "bg-amber-500/10 text-amber-300" },
  { label: "Terlambat 61–90 hari", mulai: -90, akhir: -61, cls: "bg-rose-500/10 text-rose-300" },
  { label: "Terlambat > 90 hari", mulai: -Infinity, akhir: -91, cls: "bg-rose-500/10 text-rose-300" },
];

export default async function LaporanPage() {
  await connection();
  const sekarang = new Date();
  const awal12Bulan = new Date(
    Date.UTC(sekarang.getUTCFullYear(), sekarang.getUTCMonth() - 11, 1)
  );
  const awalTahun = Date.UTC(sekarang.getUTCFullYear(), 0, 1);

  const [
    invoicesTerbuka,
    pembayaran12,
    pembayaranTahun,
    invoiceTahun,
    invoiceTahunDetail,
    pembayaranTahunDetail,
    pembayaranSemua,
  ] = await Promise.all([
    prisma.invoice.findMany({
      where: { status: "TERKIRIM" },
      include: {
        items: true,
        pembayaran: { select: { jumlah: true } },
        pelanggan: { select: { nama: true } },
      },
      orderBy: [{ jatuhTempo: "asc" }],
    }),
    prisma.pembayaran.findMany({
      where: { tanggal: { gte: awal12Bulan } },
      select: { tanggal: true, jumlah: true },
    }),
    prisma.pembayaran.aggregate({
      where: { tanggal: { gte: new Date(awalTahun) } },
      _sum: { jumlah: true },
    }),
    prisma.invoice.aggregate({
      where: { tanggal: { gte: new Date(awalTahun) } },
      _count: true,
    }),
    prisma.invoice.findMany({
      where: { status: { not: "DRAFT" }, tanggal: { gte: new Date(awalTahun) } },
      select: { layanan: { select: { nama: true } }, items: true },
    }),
    prisma.pembayaran.findMany({
      where: { tanggal: { gte: new Date(awalTahun) } },
      select: {
        jumlah: true,
        invoice: { select: { pelanggan: { select: { nama: true } } } },
      },
    }),
    prisma.pembayaran.findMany({ select: { tanggal: true, jumlah: true } }),
  ]);

  // Tagihan per layanan (nilai kotor, invoice non-draft tahun berjalan)
  const perLayanan = new Map<string, number>();
  for (const inv of invoiceTahunDetail) {
    const kunci = inv.layanan?.nama ?? "Tanpa layanan";
    const nilai = inv.items.reduce((a, it) => a + it.qty * it.hargaSatuan, 0);
    perLayanan.set(kunci, (perLayanan.get(kunci) ?? 0) + nilai);
  }
  const daftarLayanan = [...perLayanan.entries()]
    .map(([nama, nilai]) => ({ nama, nilai }))
    .sort((a, b) => b.nilai - a.nilai)
    .slice(0, 6);
  const maksLayanan = Math.max(...daftarLayanan.map((d) => d.nilai), 1);

  // Pelanggan teratas (pembayaran tahun berjalan)
  const perPelanggan = new Map<string, number>();
  for (const p of pembayaranTahunDetail) {
    const kunci = p.invoice.pelanggan.nama;
    perPelanggan.set(kunci, (perPelanggan.get(kunci) ?? 0) + p.jumlah);
  }
  const pelangganTeratas = [...perPelanggan.entries()]
    .map(([nama, jumlah]) => ({ nama, jumlah }))
    .sort((a, b) => b.jumlah - a.jumlah)
    .slice(0, 5);

  // Pendapatan per tahun
  const perTahun = new Map<number, number>();
  for (const p of pembayaranSemua) {
    const th = p.tanggal.getUTCFullYear();
    perTahun.set(th, (perTahun.get(th) ?? 0) + p.jumlah);
  }
  const daftarTahun = [...perTahun.entries()]
    .map(([tahun, jumlah]) => ({ tahun, jumlah }))
    .sort((a, b) => b.tahun - a.tahun)
    .slice(0, 6);

  // Umur piutang
  const perBuket = BUKET.map((b) => ({ ...b, jumlah: 0, total: 0 }));
  const detail: {
    nomor: string;
    pelanggan: string;
    sisa: number;
    jatuhTempo: string | null;
    terlambatHari: number;
  }[] = [];
  for (const inv of invoicesTerbuka) {
    const { total } = hitungTotal(inv.items, inv.diskonPersen, inv.ppnPersen);
    const dibayar = inv.pembayaran.reduce((a, p) => a + p.jumlah, 0);
    const sisa = total - dibayar;
    if (sisa <= 0) continue;
    const hari = inv.jatuhTempo ? sisaHari(inv.jatuhTempo.toISOString()) : null;
    const buket = perBuket.find(
      (b) =>
        hari !== null && hari >= b.mulai && hari <= b.akhir && b.mulai <= b.akhir
    );
    const idx = buket
      ? perBuket.indexOf(buket)
      : perBuket.findIndex((b) => b.label === "Belum jatuh tempo");
    perBuket[idx].jumlah += 1;
    perBuket[idx].total += sisa;
    detail.push({
      nomor: inv.nomor,
      pelanggan: inv.pelanggan.nama,
      sisa,
      jatuhTempo: inv.jatuhTempo ? inv.jatuhTempo.toISOString() : null,
      terlambatHari: hari !== null ? Math.max(-hari, 0) : 0,
    });
  }
  detail.sort((a, b) => b.terlambatHari - a.terlambatHari);
  const totalPiutang = detail.reduce((a, d) => a + d.sisa, 0);

  // Grafik 12 bulan
  const grafik: { label: string; jumlah: number; tahun: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(
      Date.UTC(sekarang.getUTCFullYear(), sekarang.getUTCMonth() - i, 1)
    );
    grafik.push({
      label: NAMA_BULAN_PENDEK[d.getUTCMonth()],
      tahun: d.getUTCFullYear(),
      jumlah: 0,
    });
  }
  const bulanSekarang = sekarang.getUTCMonth();
  const tahunSekarang = sekarang.getUTCFullYear();
  for (const p of pembayaran12) {
    const selisih =
      (tahunSekarang - p.tanggal.getUTCFullYear()) * 12 +
      (bulanSekarang - p.tanggal.getUTCMonth());
    const idx = 11 - selisih;
    if (idx >= 0 && idx < 12) grafik[idx].jumlah += p.jumlah;
  }
  const maks = Math.max(...grafik.map((g) => g.jumlah), 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Laporan</h1>
          <p className="mt-1 text-sm text-slate-500">
            Ringkasan keuangan tahun berjalan dan analisis piutang.
          </p>
        </div>
        <a href="/api/laporan/excel" className="tombol-halus">
          Unduh Excel
        </a>
      </div>

      {/* Bento grid */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-6">
        {/* Hero: total piutang */}
        <div className="kaca col-span-2 overflow-hidden bg-gradient-to-br from-cyan-500/15 via-white/[0.03] to-transparent p-5 sm:p-6 md:col-span-2">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Total piutang
          </p>
          <p className="angka mt-3 truncate text-3xl font-bold text-cyan-300 sm:text-4xl">
            {formatRupiah(totalPiutang)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {detail.length} invoice belum lunas
          </p>
        </div>

        {/* Pembayaran masuk tahun */}
        <div className="kaca col-span-2 p-5 sm:p-6 md:col-span-2">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Masuk tahun {tahunSekarang}
          </p>
          <p className="angka mt-3 truncate text-2xl font-bold text-emerald-300 sm:text-3xl">
            {formatRupiah(pembayaranTahun._sum.jumlah ?? 0)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Total pembayaran diterima
          </p>
        </div>

        {/* Invoice tahun */}
        <div className="kaca col-span-1 p-4 sm:p-5 md:col-span-1">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Invoice
          </p>
          <p className="angka mt-2 truncate text-2xl font-bold text-slate-100 sm:text-3xl">
            {invoiceTahun._count}
          </p>
          <p className="mt-2 hidden text-xs text-slate-500 sm:block">
            Diterbitkan tahun ini
          </p>
        </div>

        {/* Belum lunas */}
        <div className="kaca col-span-1 p-4 sm:p-5 md:col-span-1">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Belum lunas
          </p>
          <p className="angka mt-2 truncate text-2xl font-bold text-slate-100 sm:text-3xl">
            {detail.length}
          </p>
          <p className="mt-2 hidden text-xs text-slate-500 sm:block">
            Invoice terbuka
          </p>
        </div>

        {/* Grafik 12 bulan */}
        <div className="kaca col-span-2 p-5 sm:p-6 md:col-span-4">
          <h2 className="text-sm font-semibold text-slate-100">
            Pembayaran 12 bulan terakhir
          </h2>
          <div className="mt-6 flex h-44 items-end gap-1 sm:gap-1.5">
            {grafik.map((g) => (
              <div
                key={`${g.tahun}-${g.label}`}
                className="flex h-full flex-1 flex-col items-center"
              >
                <div className="flex w-full flex-1 items-end">
                  <div
                    className={`w-full rounded-t ${g.jumlah > 0 ? "bg-gradient-to-t from-cyan-600/80 to-cyan-300 shadow-[0_0_14px_-2px_rgba(34,211,238,0.5)]" : "bg-white/10"}`}
                    style={{
                      height: `${Math.max((g.jumlah / maks) * 100, g.jumlah > 0 ? 6 : 2)}%`,
                    }}
                    title={formatRupiah(g.jumlah)}
                  />
                </div>
                <p className="mt-1 hidden text-[10px] text-slate-500 md:block">
                  {g.jumlah > 0 ? formatRpPendek(g.jumlah) : ""}
                </p>
                <p className="text-[10px] text-slate-500 sm:text-xs">{g.label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Umur piutang */}
        <div className="kaca col-span-2 p-5 sm:p-6 md:col-span-2">
          <h2 className="text-sm font-semibold text-slate-100">Umur piutang</h2>
          {totalPiutang === 0 && detail.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">
              Tidak ada piutang — semua invoice terkirim sudah lunas.
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {perBuket.map((b) => (
                <li
                  key={b.label}
                  className={`rounded-lg px-3 py-2 ${b.jumlah > 0 ? b.cls : "bg-white/[0.04] text-slate-600"}`}
                >
                  <p className="text-xs font-medium">{b.label}</p>
                  <p className="angka mt-0.5 text-sm font-bold">
                    {formatRupiah(b.total)}
                  </p>
                  <p className="text-[10px]">{b.jumlah} invoice</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Tagihan per layanan */}
        <div className="kaca col-span-2 p-5 sm:p-6 md:col-span-2">
          <h2 className="text-sm font-semibold text-slate-100">
            Tagihan per layanan
          </h2>
          <p className="mt-1 text-xs text-slate-500">Tahun {tahunSekarang}</p>
          {daftarLayanan.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">
              Belum ada invoice terbit tahun ini.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {daftarLayanan.map((l) => (
                <li key={l.nama}>
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="truncate text-slate-300">{l.nama}</span>
                    <span className="angka shrink-0 font-medium text-slate-200">
                      {formatRpPendek(l.nilai)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-cyan-400"
                      style={{ width: `${(l.nilai / maksLayanan) * 100}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Pelanggan teratas */}
        <div className="kaca col-span-2 p-5 sm:p-6 md:col-span-2">
          <h2 className="text-sm font-semibold text-slate-100">
            Pelanggan teratas
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Pembayaran masuk tahun {tahunSekarang}
          </p>
          {pelangganTeratas.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">
              Belum ada pembayaran tahun ini.
            </p>
          ) : (
            <ol className="mt-4 space-y-2">
              {pelangganTeratas.map((p, i) => (
                <li
                  key={p.nama}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="angka flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-500/15 text-[10px] font-bold text-cyan-300">
                      {i + 1}
                    </span>
                    <span className="truncate text-slate-300">{p.nama}</span>
                  </span>
                  <span className="angka shrink-0 font-medium text-slate-200">
                    {formatRpPendek(p.jumlah)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* Pendapatan per tahun */}
        <div className="kaca col-span-2 p-5 sm:p-6 md:col-span-2">
          <h2 className="text-sm font-semibold text-slate-100">
            Pendapatan per tahun
          </h2>
          <p className="mt-1 text-xs text-slate-500">Seluruh pembayaran</p>
          {daftarTahun.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">
              Belum ada pembayaran tercatat.
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {daftarTahun.map((t) => (
                <li
                  key={t.tahun}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className="text-slate-300">{t.tahun}</span>
                  <span className="angka font-medium text-emerald-300">
                    {formatRpPendek(t.jumlah)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Rincian piutang */}
        <div className="kaca col-span-2 md:col-span-6">
          <div className="border-b border-white/10 px-5 py-4 sm:px-6">
            <h2 className="text-sm font-semibold text-slate-100">
              Rincian piutang
            </h2>
          </div>
          {detail.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-slate-500">
              Tidak ada piutang — semua invoice terkirim sudah lunas.
            </p>
          ) : (
            <>
              {/* Tabel detail */}
              <table className="tabel hidden md:table">
                <thead>
                  <tr className="border-b border-white/10 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-6 py-3 font-medium">Invoice</th>
                    <th className="px-6 py-3 font-medium">Pelanggan</th>
                    <th className="px-6 py-3 font-medium">Jatuh tempo</th>
                    <th className="px-6 py-3 font-medium text-right">Keterlambatan</th>
                    <th className="px-6 py-3 font-medium text-right">Sisa</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.map((d) => (
                    <tr key={d.nomor} className="border-b border-white/10 last:border-0">
                      <td className="px-6 py-3 font-medium">{d.nomor}</td>
                      <td className="px-6 py-3 text-slate-400">{d.pelanggan}</td>
                      <td className="px-6 py-3 text-slate-400">
                        {d.jatuhTempo ? formatTanggal(d.jatuhTempo) : "—"}
                      </td>
                      <td className="px-6 py-3 text-right">
                        {d.terlambatHari > 0 ? (
                          <span className="badge badge-rose">
                            {d.terlambatHari} hari
                          </span>
                        ) : (
                          <span className="text-xs text-slate-600">Belum jatuh tempo</span>
                        )}
                      </td>
                      <td className="px-6 py-3 text-right font-medium">
                        {formatRupiah(d.sisa)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {/* Kartu mobile */}
              <ul className="divide-y divide-white/10 px-4 md:hidden">
                {detail.map((d) => (
                  <li key={d.nomor} className="flex items-start justify-between gap-2 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium">{d.nomor}</p>
                      <p className="text-xs text-slate-500">
                        {d.pelanggan}
                        {d.jatuhTempo ? ` · ${formatTanggal(d.jatuhTempo)}` : ""}
                      </p>
                      {d.terlambatHari > 0 && (
                        <span className="badge badge-rose mt-1">
                          Terlambat {d.terlambatHari} hari
                        </span>
                      )}
                    </div>
                    <p className="whitespace-nowrap font-medium">{formatRupiah(d.sisa)}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {/* Cadangan */}
        <div className="kaca col-span-2 p-5 sm:p-6 md:col-span-6">
          <h2 className="text-sm font-semibold text-slate-100">Cadangan data</h2>
          <p className="mt-1 text-sm text-slate-500">
            Unduh seluruh data (pengaturan, pelanggan, layanan, invoice, pembayaran,
            kwitansi) sebagai file JSON, atau pulihkan dari cadangan sebelumnya.
            Memulihkan akan <b>mengganti seluruh data saat ini</b>.
          </p>
          <CadanganKontrol />
        </div>
      </div>
    </div>
  );
}
