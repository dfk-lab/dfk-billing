import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { catatDeposit, METODE_DEPOSIT } from "@/lib/deposit";

type Konteks = { params: Promise<{ id: string }> };

export async function DELETE(_request: Request, { params }: Konteks) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }
  const pembayaran = await prisma.pembayaran.findUnique({
    where: { id },
    include: { invoice: { select: { pelangganId: true, nomor: true } } },
  });
  if (!pembayaran) {
    return NextResponse.json({ error: "Pembayaran tidak ditemukan." }, { status: 404 });
  }
  try {
    await prisma.pembayaran.delete({ where: { id } });
  } catch {
    return NextResponse.json(
      { error: "Pembayaran tidak ditemukan." },
      { status: 404 }
    );
  }
  // Pembayaran dari deposit dibatalkan — uangnya kembali jadi saldo deposit.
  if (pembayaran.metode === METODE_DEPOSIT) {
    await catatDeposit(
      pembayaran.invoice.pelangganId,
      pembayaran.jumlah,
      `Kembali ke deposit — ${pembayaran.invoice.nomor} dibatalkan`
    );
  }
  return NextResponse.json({ ok: true });
}
