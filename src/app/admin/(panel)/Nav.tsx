"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/admin", label: "Resumen" },
  { href: "/admin/invitaciones", label: "Invitaciones" },
  { href: "/admin/importar", label: "Importar" },
  { href: "/admin/envio", label: "Envío" },
  { href: "/admin/configuracion", label: "Configuración" },
];

export function Nav() {
  const path = usePathname();
  return LINKS.map(({ href, label }) => {
    const active = href === "/admin" ? path === href : path.startsWith(href);
    return (
      <Link key={href} href={href} aria-current={active ? "page" : undefined}>
        {label}
      </Link>
    );
  });
}
