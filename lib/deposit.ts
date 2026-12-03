import { prisma } from "@/lib/prisma";
import { hitungTotal } from "@/lib/format";
import { buatPembayaranDenganKwitansi } from "@/lib/pembayaran";

export const METODE_DEPOSIT = "DEPOSIT";

export async function saldoDeposit(pelangganId: number): Promise<number> {
  const agg = await prisma.deposit.aggregate({
    where: { pelangganId },
    _sum: { jumlah: true },
  });
  return Math.max(agg._sum.jumlah ?? 0, 0);
}

export async function catatDeposit(
  pelangganId: number,
  jumlah: number,
  keterangan: string
) {
  return prisma.deposit.create({
    data: { pelangganId, jumlah, keterangan },
  });
}

// Saldo + riwayat terbaru untuk tampilan admin.
export async function infoDeposit(pelangganId: number) {
  const [saldo, entri] = await Promise.all([
    saldoDeposit(pelangganId),
    prisma.deposit.findMany({
      where: { pelangganId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 8,
    }),
  ]);
  return { saldo, entri };
}

// Pakai deposit (maks `saldo`) untuk satu invoice terbuka. Return jumlah terpakai.
async function pakaiKeInvoice(invoiceId: number, saldo: number): Promise<number> {
  const inv = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { items: true, pembayaran: { select: { jumlah: true } } },
  });
  if (!inv || inv.status === "DRAFT") return 0;
  const { total } = hitungTotal(inv.items, inv.diskonPersen, inv.ppnPersen);
  const dibayar = inv.pembayaran.reduce((a, p) => a + p.jumlah, 0);
  const pakai = Math.min(saldo, Math.max(total - dibayar, 0));
  if (pakai <= 0) return 0;

  const setting = await prisma.setting.findFirst();
  await buatPembayaranDenganKwitansi(inv.id, {
    jumlah: pakai,
    tanggal: new Date(),
    metode: METODE_DEPOSIT,
    catatan: "Pembayaran otomatis dari deposit",
    penerima: setting?.namaPemilik?.trim() || null,
  });
  await prisma.deposit.create({
    data: {
      pelangganId: inv.pelangganId,
      jumlah: -pakai,
      keterangan: `Dipakai membayar ${inv.nomor}`,
    },
  });
  return pakai;
}

// Terapkan deposit pelanggan ke semua invoice terbuka, terlama lebih dulu.
// Return total yang terpakai.
export async function terapkanDeposit(pelangganId: number): Promise<number> {
  let saldo = await saldoDeposit(pelangganId);
  if (saldo <= 0) return 0;
  const terbuka = await prisma.invoice.findMany({
    where: { pelangganId, status: { not: "DRAFT" } },
    orderBy: [{ tanggal: "asc" }, { id: "asc" }],
  });
  let terpakai = 0;
  for (const inv of terbuka) {
    if (saldo <= 0) break;
    const pakai = await pakaiKeInvoice(inv.id, saldo);
    saldo -= pakai;
    terpakai += pakai;
  }
  return terpakai;
}
