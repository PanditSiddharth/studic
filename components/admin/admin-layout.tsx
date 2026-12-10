"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  BookOpen, Bell, FileText, GitPullRequest, GraduationCap, LayoutDashboard, SearchCheck, Sparkles,
  Menu, MessageSquare, Package, PlusCircle, ShoppingCart, Star, Users, X,
} from "lucide-react";
import { ModeToggle } from "@/components/mode-toggle";
import { NavbarDropdown } from "@/components/navbar/navbar-dropdown";
import "./admin-mobile.css";

const groups = [
  { title: "Workspace", items: [
    { label: "Overview", href: "/admin", icon: LayoutDashboard },
    { label: "AI Studio", href: "/admin/ai", icon: Sparkles },
    { label: "SEO audit", href: "/admin/seo", icon: SearchCheck },
  ]},
  { title: "Content", items: [
    { label: "Courses", href: "/admin/courses", icon: GraduationCap },
    { label: "Articles", href: "/admin/blogs", icon: FileText },
    { label: "Products", href: "/admin/products", icon: Package },
    { label: "Create content", href: "/admin/add-course", icon: PlusCircle },
  ]},
  { title: "Platform", items: [
    { label: "Users", href: "/admin/users", icon: Users },
    { label: "Notifications", href: "/admin/notifications", icon: Bell },
    { label: "Contributions", href: "/admin/contributions", icon: GitPullRequest },
    { label: "Orders", href: "/admin/orders", icon: ShoppingCart },
    { label: "Enrollments", href: "/admin/enrollments", icon: BookOpen },
    { label: "Reviews", href: "/admin/reviews", icon: Star },
    { label: "Support queries", href: "/admin/queries", icon: MessageSquare },
    { label: "Chats", href: "/chat", icon: MessageSquare },
    { label: "Chat media", href: "/admin/chat-settings", icon: MessageSquare },
  ]},
];

const isActive = (pathname: string, href: string) =>
  href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(href + "/");

function SidebarNav({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav className="flex-1 space-y-8 overflow-y-auto overscroll-contain px-4 py-7">
      {groups.map((group) => <div key={group.title}>
        <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground/70">{group.title}</p>
        <div className="space-y-1">{group.items.map((item) => (
          <Link key={item.href} href={item.href} onClick={onNavigate} className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all ${isActive(pathname, item.href) ? "bg-primary text-primary-foreground shadow-md shadow-primary/20" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
            <item.icon size={17} strokeWidth={1.8}/><span>{item.label}</span>
          </Link>
        ))}</div>
      </div>)}
    </nav>
  );
}

function Brand({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link href="/admin" onClick={onNavigate} className="flex min-w-0 items-center gap-3">
      <Image src="/studic-neon-orbit-logo.png" alt="" aria-hidden="true" width={40} height={40} className="h-10 w-10 rounded-full object-cover" />
      <span><span className="block text-base font-semibold tracking-tight">Studic</span><span className="mt-0.5 block text-xs text-muted-foreground">Admin control center</span></span>
    </Link>
  );
}

function SidebarFooter() {
  return (
    <div className="m-4 rounded-2xl border bg-muted/50 p-4"><p className="text-xs font-medium">Content, commerce & community</p><div className="mt-3 flex items-center justify-between"><span className="text-xs text-muted-foreground">Appearance</span><ModeToggle /></div></div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);
  const currentLabel = groups.flatMap((g) => g.items).find((item) => isActive(pathname, item.href))?.label || "Workspace";

  // Lock page scroll while the mobile drawer is open, and close it on Escape or desktop resize.
  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onResize = () => { if (desktop.matches) setMenuOpen(false); };
    window.addEventListener("keydown", onKeyDown);
    desktop.addEventListener("change", onResize);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      desktop.removeEventListener("change", onResize);
    };
  }, [menuOpen]);

  return (
    <div className="admin-shell min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-72 border-r bg-card lg:flex lg:flex-col">
        <div className="flex h-20 items-center border-b px-7"><Brand /></div>
        <SidebarNav pathname={pathname} />
        <SidebarFooter />
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Admin menu">
          <div className="absolute inset-0 bg-black/60" onClick={closeMenu} />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r bg-card shadow-2xl">
            <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b px-4">
              <Brand onNavigate={closeMenu} />
              <button type="button" onClick={closeMenu} aria-label="Close menu" className="rounded-lg p-2 hover:bg-muted"><X size={20} /></button>
            </div>
            <SidebarNav pathname={pathname} onNavigate={closeMenu} />
            <SidebarFooter />
          </aside>
        </div>
      )}

      <div className="min-w-0 lg:pl-72">
        <header className="sticky top-0 z-30 border-b bg-background/85 px-3 backdrop-blur-xl sm:px-8">
          <div className="flex h-16 items-center justify-between gap-3 lg:h-20">
            <div className="flex min-w-0 items-center gap-2">
              <button type="button" onClick={() => setMenuOpen(true)} aria-label="Open menu" aria-expanded={menuOpen} className="shrink-0 rounded-lg border p-2 hover:bg-muted lg:hidden"><Menu size={20} /></button>
              <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">Studic / Admin</p><p className="mt-1 truncate text-lg font-semibold tracking-tight">{currentLabel}</p></div>
            </div>
            <NavbarDropdown />
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}
