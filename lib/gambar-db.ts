import { prisma } from "@/lib/prisma";
import { berkasKeDataUrl } from "@/lib/upload";

const KUNCI_GAMBAR = ["logo", "gambarTandaTangan", "gambarQris"] as const;

// Nilai lama menunjuk ke berkas di UPLOAD_DIR yang bisa musnah bersama kontainer.
// Sekali jalan saat aplikasi hidup: salin isinya ke basis data sebagai data URL.
export async function migrasiGambarKeBasisData(): Promise<void> {
  const setting = await prisma.setting.findFirst();
  if (!setting) return;
  const data: Record<string, string> = {};
  for (const kunci of KUNCI_GAMBAR) {
    const nilai = setting[kunci];
    if (typeof nilai !== "string" || !nilai.startsWith("/api/berkas/")) continue;
    const url = berkasKeDataUrl(nilai);
    if (url) data[kunci] = url;
  }
  if (Object.keys(data).length === 0) return;
  await prisma.setting.update({ where: { id: setting.id }, data });
  console.log(
    `[dfk] gambar lama dipindah ke basis data: ${Object.keys(data).join(", ")}`
  );
}
