"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

// Mismo mapeo que HOME_BY_ROLE en lib/auth: el cliente va a su panel y el
// resto (dev/admin) al dashboard. Sin sesión, se usa la landing pública.
function destinationFor(user) {
  if (!user) return "/inicio";
  return user.role === "client" ? "/cliente" : "/";
}

async function resolveDestination() {
  try {
    const res = await fetch("/api/auth/me", {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json().catch(() => null);
    const user = res.ok && data?.success ? data.user : null;
    return destinationFor(user);
  } catch {
    return "/inicio";
  }
}

export default function BackToHomeButton({ className = "" }) {
  const router = useRouter();
  const destinationRef = useRef(null);
  const [href, setHref] = useState("/inicio");

  useEffect(() => {
    let active = true;

    resolveDestination().then((destination) => {
      if (!active) return;
      destinationRef.current = destination;
      setHref(destination);
    });

    return () => {
      active = false;
    };
  }, []);

  const handleClick = async (event) => {
    // Si el destino ya se resolvió, dejamos que el <Link> navegue solo.
    if (destinationRef.current) return;

    // Click antes de que termine el fetch de sesión: resolvemos y navegamos
    // a mano para no caer en /inicio teniendo una sesión activa.
    event.preventDefault();
    const destination = await resolveDestination();
    destinationRef.current = destination;
    router.push(destination);
  };

  return (
    <Link href={href} onClick={handleClick} className={className}>
      <ArrowLeft className="h-3.5 w-3.5" />
      Volver al inicio
    </Link>
  );
}
