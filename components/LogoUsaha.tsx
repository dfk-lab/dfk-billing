"use client";

import { useEffect, useState } from "react";

const ACARA_LOGO = "dfk:logo-berubah";

// Browser tidak pernah mengambil ulang <img> dengan src yang sama, jadi
// komponen yang sudah terpasang (sidebar/header) harus diberi tahu agar memuat ulang.
export function beriTahuLogoBerubah() {
  window.dispatchEvent(new Event(ACARA_LOGO));
}

export default function LogoUsaha({
  size = 36,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  const [versi, setVersi] = useState(0);
  useEffect(() => {
    const muatUlang = () => setVersi((v) => v + 1);
    window.addEventListener(ACARA_LOGO, muatUlang);
    return () => window.removeEventListener(ACARA_LOGO, muatUlang);
  }, []);
  return (
    <img
      src={versi ? `/api/logo?v=${versi}` : "/api/logo"}
      alt="Logo usaha"
      width={size}
      height={size}
      className={`logo-hidup rounded-lg object-contain ${className}`}
    />
  );
}
