import { requireAdmin } from "@/lib/auth";
import { logoutAction } from "../actions";
import { Nav } from "./Nav";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <>
      <nav className="admin-nav" aria-label="Panel">
        <Nav />
        <form action={logoutAction}>
          <button>Salir</button>
        </form>
      </nav>
      <main>{children}</main>
    </>
  );
}
