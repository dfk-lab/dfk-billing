import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buatPaymentLink } from "@/lib/midtrans";
import { hitungTotal } from "@/lib/format";

type Konteks = { params: Promise<{ kode: string }> };

const BATAS_BAWAH = 1000;
const BATAS_ATAS = 100_000_000;

// Halaman ini publik — batasi pembuatan link agar tidak disalahgunakan.
const percobaan = new Map<string, { jumlah: number; kedaluwarsa: number }>();
function terlaluSering(kode: string) {
  const kini = Date.now();
  if (percobaan.size > 1000) {
    for (const [k, v] of percobaan) if (v.kedaluwarsa < kini) percobaan.delete(k);
  }
  const rekam = percobaan.get(kode);
  if (!rekam || rekam.kedaluwarsa < kini) {
    percobaan.set(kode, { jumlah: 1, kedaluwarsa: kini + 10 * 60_000 });
    return false;
  }
  rekam.jumlah += 1;
  return rekam.jumlah > 8;
}

export async function POST(request: Request, { params }: Konteks) {
  const { kode } = await params;
  if (!/^[0-9a-f]{32}$/.test(kode)) {
    return NextResponse.json({ ok: false, pesan: "Kode tagihan tidak valid." }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const jumlah = Number(body.jumlah);
  if (!Number.isInteger(jumlah) || jumlah < BATAS_BAWAH || jumlah > BATAS_ATAS) {
    return NextResponse.json(
      { ok: false, pesan: "Jumlah pembayaran tidak valid." },
      { status: 400 }
    );
  }
  const inv = await prisma.invoice.findUnique({
    where: { kodeTagihan: kode },
    include: { items: true, pembayaran: { select: { jumlah: true } } },
  });
  if (!inv || inv.status === "DRAFT") {
    return NextResponse.json({ ok: false, pesan: "Tagihan tidak ditemukan." }, { status: 404 });
  }
  const { total } = hitungTotal(inv.items, inv.diskonPersen, inv.ppnPersen);
  const dibayar = inv.pembayaran.reduce((a, p) => a + p.jumlah, 0);
  const sisa = Math.max(total - dibayar, 0);
  if (sisa <= 0) {
    return NextResponse.json({ ok: false, pesan: "Tagihan ini sudah lunas." }, { status: 400 });
  }
  if (jumlah > total * 3) {
    return NextResponse.json(
      { ok: false, pesan: "Jumlah melebihi batas pembayaran di muka." },
      { status: 400 }
    );
  }
  if (terlaluSering(kode)) {
    return NextResponse.json(
      { ok: false, pesan: "Terlalu sering membuat link pembayaran — coba lagi beberapa menit lagi." },
      { status: 429 }
    );
  }
  const hasil = await buatPaymentLink(inv.id, jumlah);
  return NextResponse.json(hasil, { status: hasil.ok ? 200 : 400 });
}
