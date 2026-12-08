#!/usr/bin/env bash
# Perbarui DFK Billing di server dengan aman.
#   ./update.sh            ambil kode terbaru, build, cadangkan basis data, pasang
#   ./update.sh pulihkan   kembalikan basis data dari cadangan terbaru (dfk.db lama disimpan)
#
# Kontainer lama tetap melayani sampai image baru berhasil dibangun, jadi kalau
# build gagal tidak ada satu menit pun aplikasi mati.
#
# Kalau stack dikelola dari berkas compose lain (CasaOS menyalinnya ke
# /var/lib/casaos/apps/...), skrip ini mengikuti berkas itu, bukan docker-compose.yml
# di repo, supaya environment dan limit dari CasaOS tidak hilang.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

folder_data="data"
folder_cadangan="cadangan-update"
berkas_db="$folder_data/dfk.db"
url_cetak="${CEK_URL:-http://127.0.0.1:4000/login}"
maks_cadangan="${MAKS_CADANGAN:-10}"
maks_tunggu="${MAKS_TUNGGU:-45}"

info() { echo "[*] $*"; }
berhenti() { echo "[!] $*" >&2; exit 1; }

# ---------- prasyarat ----------
command -v docker >/dev/null 2>&1 || berhenti "docker tidak ada di PATH."
docker info >/dev/null 2>&1 || berhenti "docker daemon tidak bisa dihubungi (coba sudo)."
if docker compose version >/dev/null 2>&1; then
  COMPOSE=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE=(docker-compose)
else
  berhenti "tidak ada 'docker compose' maupun 'docker-compose'."
fi
[ -f docker-compose.yml ] || berhenti "jalankan skrip ini dari folder repo dfk-billing."

# CasaOS memindahkan stack ke folder aplikasinya sendiri, jadi berkas compose yang
# benar-benar mengelola kontainer belum tentu docker-compose.yml di repo. Memakai
# berkas repo untuk stop/up akan membuang environment & limit yang dipasang CasaOS.
berkas_compose="docker-compose.yml"
nama_kontainer="$(docker ps -a --format '{{.Names}}' | grep -E '(^|[-_])dfk-billing([-_][0-9]+)?$' | head -1 || true)"
if [ -n "$nama_kontainer" ]; then
  sana="$(docker inspect "$nama_kontainer" --format '{{ index .Config.Labels "com.docker.compose.project.config_files" }}' 2>/dev/null || true)"
  if [ ! -f "${sana:-}" ]; then
    kerja="$(docker inspect "$nama_kontainer" --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' 2>/dev/null || true)"
    [ -n "$kerja" ] && [ -f "$kerja/docker-compose.yml" ] && sana="$kerja/docker-compose.yml"
  fi
  if [ -f "${sana:-}" ] && [ "$(realpath "$sana")" != "$(realpath docker-compose.yml)" ]; then
    berkas_compose="$sana"
    image_aktif="$(docker inspect "$nama_kontainer" --format '{{.Config.Image}}')"
    info "stack dikelola $berkas_compose — kontainer baru dibuat dari berkas itu."
    sumber_data="$(docker inspect "$nama_kontainer" --format '{{range .Mounts}}{{if eq .Destination "/app/data"}}{{.Source}}{{end}}{{end}}')"
    if [ -n "$sumber_data" ] && [ "$(realpath "$sumber_data" 2>/dev/null || echo "$sumber_data")" != "$(realpath "$folder_data" 2>/dev/null || echo "$folder_data")" ]; then
      berhenti "kontainer aktif membaca basis data dari $sumber_data, bukan $folder_data di folder ini — cadangan akan salah sasaran."
    fi
  fi
fi

# .env hanya wajib bila berkas compose yang dipakai masih menunggu ${AUTH_SECRET} dari sana.
if grep -q '\${AUTH_SECRET' "$berkas_compose"; then
  [ -f .env ] || berhenti "tidak ada .env di folder ini — lihat README bagian CasaOS."
  sekret="$(grep -E '^AUTH_SECRET=' .env | tail -1 | cut -d= -f2- | tr -d "\"' " || true)"
  [ -n "$sekret" ] || berhenti "AUTH_SECRET kosong di .env — kontainer akan menolak start."
  case "$sekret" in
  dfk-billing-rahasia-lokal | SILAKAN-GANTI-KUNCI-INI-DENGAN-STRING-ACAK-PANJANG)
    berhenti "AUTH_SECRET masih nilai default — ganti dengan string acak panjang di .env." ;;
  esac
fi

panggil_compose() { "${COMPOSE[@]}" -f "$berkas_compose" "$@"; }

# ---------- pulihkan ----------
if [ "${1:-}" = "pulihkan" ]; then
  sumber="$(ls -1t "$folder_cadangan"/dfk-*.db 2>/dev/null | head -1 || true)"
  [ -n "$sumber" ] || berhenti "tidak ada cadangan di $folder_cadangan."
  echo "Basis data akan diambil dari: $sumber"
  [ -f "$berkas_db" ] && echo "dfk.db yang sekarang disimpan sebagai $berkas_db.sebelum-dipulihkan"
  read -r -p "Lanjut? ketik 'ya': " jawab
  [ "$jawab" = "ya" ] || berhenti "dibatalkan, tidak ada yang diubah."
  panggil_compose stop
  if [ -f "$berkas_db" ]; then
    mv "$berkas_db" "$berkas_db.sebelum-dipulihkan-$(date +%Y%m%d-%H%M%S)"
  fi
  rm -f "$berkas_db-wal" "$berkas_db-shm"
  cp "$sumber" "$berkas_db"
  panggil_compose up -d
  echo "[+] Basis data dipulihkan dari $sumber."
  exit 0
fi

# ---------- update ----------
git rev-parse --git-dir >/dev/null 2>&1 || berhenti "folder ini bukan repo git."
kotor="$(git status --porcelain --untracked-files=no)"
[ -z "$kotor" ] || berhenti "ada perubahan kode yang belum ter-commit di server:
$kotor
Simpan/stash dulu (jangan edit kode langsung di server)."
tak_track="$(git ls-files --others --exclude-standard)"
if [ -n "$tak_track" ]; then
  info "berkas tidak ter-track di server (dibiarkan, tidak disentuh):"
  echo "$tak_track" | sed 's/^/      /'
fi

info "mengambil kode terbaru dari GitHub…"
cabang="$(git rev-parse --abbrev-ref HEAD)"
git fetch --quiet origin
git pull --ff-only --quiet origin "$cabang"
info "kode kini: $(git log --oneline -1)"

info "membangun image baru (kontainer lama masih melayani)…"
if [ "$berkas_compose" = "docker-compose.yml" ] || grep -q '^[[:space:]]*build:' "$berkas_compose"; then
  panggil_compose build || berhenti "build gagal — kontainer lama TIDAK disentuh, aplikasi masih hidup."
else
  docker build -t "${image_aktif:-dfk-billing:latest}" . || berhenti "build gagal — kontainer lama TIDAK disentuh, aplikasi masih hidup."
fi

if command -v curl >/dev/null 2>&1; then
  cek_url() { curl -fsS -o /dev/null --max-time 5 "$1" 2>/dev/null; }
elif command -v wget >/dev/null 2>&1; then
  cek_url() { wget -q -O /dev/null -T 5 "$1"; }
else
  cek_url() { return 0; }
  info "curl/wget tidak ada — pemeriksaan HTTP dilewati."
fi

mkdir -p "$folder_cadangan"
info "menghentikan kontainer sebentar untuk mencadangkan basis data…"
panggil_compose stop

if [ -f "$berkas_db" ]; then
  cap="$(date +%Y%m%d-%H%M%S)"
  salin="$folder_cadangan/dfk-$cap.db"
  cp "$berkas_db" "$salin"
  for akhir in -wal -shm; do
    if [ -f "$berkas_db$akhir" ]; then cp "$berkas_db$akhir" "$salin$akhir"; fi
  done
  info "basis data dicadangkan: $salin ($(du -h "$salin" | cut -f1))"
  ls -1t "$folder_cadangan"/dfk-*.db 2>/dev/null |
    tail -n +$((maks_cadangan + 1)) |
    while read -r lama; do rm -f "$lama" "$lama-wal" "$lama-shm"; done
else
  info "belum ada $berkas_db — pencadangan dilewati."
fi

info "memasang kontainer baru…"
panggil_compose up -d

info "menunggu aplikasi siap di $url_cetak…"
siap=0
for _ in $(seq 1 "$maks_tunggu"); do
  if cek_url "$url_cetak"; then
    siap=1
    break
  fi
  sleep 2
done

if [ "$siap" != 1 ]; then
  echo "[!] Aplikasi tidak menjawab dalam $((maks_tunggu * 2)) detik. Log terakhir:" >&2
  panggil_compose logs --tail 40 || true
  echo "[!] Basis data cadangan ada di $folder_cadangan. Pulihkan dengan: ./update.sh pulihkan" >&2
  exit 1
fi

kode_logo="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:4000/api/logo 2>/dev/null || echo 000)"
if [ "$kode_logo" = 200 ]; then
  info "logo: terbaca dari basis data."
else
  info "logo: belum ada (HTTP $kode_logo) — unggah di menu Pengaturan, sekarang tersimpan aman di basis data."
fi

if [ "${PRUNE:-1}" = 1 ]; then
  docker image prune -f >/dev/null 2>&1 || true
fi

echo "[+] Selesai: $(git log --oneline -1)"
echo "    Cadangan: $(ls -1 "$folder_cadangan"/dfk-*.db 2>/dev/null | wc -l) berkas di $folder_cadangan (maks $maks_cadangan)"
