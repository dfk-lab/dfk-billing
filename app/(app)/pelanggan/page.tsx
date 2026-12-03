import { prisma } from "@/lib/prisma";
import PelangganClient from "./PelangganClient";

export const instant = false;

export default async function PelangganPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const q = (await searchParams).q?.trim() ?? "";
  const [daftar, agg] = await Promise.all([
    prisma.pelanggan.findMany({
      where: q
        ? {
            OR: [
              { nama: { contains: q } },
              { perusahaan: { contains: q } },
              { telepon: { contains: q } },
              { email: { contains: q } },
            ],
          }
        : undefined,
      orderBy: { nama: "asc" },
    }),
    prisma.deposit.groupBy({ by: ["pelangganId"], _sum: { jumlah: true } }),
  ]);
  const deposit = new Map(agg.map((a) => [a.pelangganId, a._sum.jumlah ?? 0]));

  return (
    <PelangganClient
      daftar={daftar.map((p) => ({
        ...p,
        deposit: Math.max(deposit.get(p.id) ?? 0, 0),
      }))}
      q={q}
    />
  );
}
