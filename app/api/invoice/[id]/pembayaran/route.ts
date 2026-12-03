import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buatPembayaranDenganKwitansi, dataPembayaran } from "@/lib/pembayaran";
import { catatDeposit, terapkanDeposit } from "@/lib/deposit";
import { hitungTotal } from "@/lib/format";
import { waPembayaranDiterima } from "@/lib/wa";

type Konteks = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Konteks) {
  const invoiceId = Number((await params).id);
  if (!Number.isInteger(invoiceId)) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }
  const body = (await request.json()) as Record<string, unknown>;
  const { error, data } = dataPembayaran(body);
  if (error.length > 0) {
    return NextResponse.json({ error: error.join(" ") }, { status: 400 });
  }

  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { items: true, pembayaran: { select: { jumlah: true } } },
  });
  if (!invoice) {
    return NextResponse.json({ error: "Invoice tidak ditemukan." }, { status: 404 });
  }

  let penerima = data.penerima;
  if (!penerima) {
    const setting = await prisma.setting.findFirst();
    penerima = setting?.namaPemilik?.trim() || null;
  }

  // Selain draft: bagian di atas sisa tagihan tidak hilang — disimpan sebagai deposit.
  const { total } = hitungTotal(invoice.items, invoice.diskonPersen, invoice.ppnPersen);
  const dibayar = invoice.pembayaran.reduce((a, p) => a + p.jumlah, 0);
  const sisa = Math.max(total - dibayar, 0);
  let jumlahCatat = data.jumlah;
  let depositBaru = 0;
  if (invoice.status !== "DRAFT") {
    jumlahCatat = Math.min(data.jumlah, sisa);
    depositBaru = data.jumlah - jumlahCatat;
  }

  try {
    let pembayaran = null;
    if (jumlahCatat > 0) {
      pembayaran = await buatPembayaranDenganKwitansi(invoiceId, {
        jumlah: jumlahCatat,
        tanggal: data.tanggal,
        metode: data.metode,
        catatan: data.catatan,
        penerima,
      });
      void waPembayaranDiterima(pembayaran.id).catch(() => {});
    }
    if (depositBaru > 0) {
      await catatDeposit(
        invoice.pelangganId,
        depositBaru,
        `Lebih bayar dari ${invoice.nomor}`
      );
      await terapkanDeposit(invoice.pelangganId);
    }
    return NextResponse.json(
      { ...(pembayaran ?? { id: 0, invoiceId }), deposit: depositBaru },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Gagal menyimpan pembayaran — terjadi tabrakan nomor kwitansi, coba lagi." },
      { status: 400 }
    );
  }
}
