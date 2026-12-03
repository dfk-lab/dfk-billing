import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { cekStatusPembayaran } from "@/lib/midtrans";
import { hitungTotal } from "@/lib/format";

type Konteks = { params: Promise<{ kode: string }> };

export async function POST(_request: Request, { params }: Konteks) {
  const { kode } = await params;
  if (!/^[0-9a-f]{32}$/.test(kode)) {
    return NextResponse.json({ ok: false, pesan: "Kode tagihan tidak valid." }, { status: 404 });
  }
  const inv = await prisma.invoice.findUnique({ where: { kodeTagihan: kode } });
  if (!inv || inv.status === "DRAFT") {
    return NextResponse.json({ ok: false, pesan: "Tagihan tidak ditemukan." }, { status: 404 });
  }
  const hasil = await cekStatusPembayaran(inv.id);
  const terbaru = await prisma.invoice.findUnique({
    where: { id: inv.id },
    include: { items: true, pembayaran: { select: { jumlah: true } } },
  });
  let sisa = 0;
  if (terbaru) {
    const { total } = hitungTotal(terbaru.items, terbaru.diskonPersen, terbaru.ppnPersen);
    const dibayar = terbaru.pembayaran.reduce((a, p) => a + p.jumlah, 0);
    sisa = Math.max(total - dibayar, 0);
  }
  return NextResponse.json({ ...hasil, sisa }, { status: hasil.ok ? 200 : 400 });
}
