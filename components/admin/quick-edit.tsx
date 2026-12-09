"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { ExternalLink, Loader2, Pencil } from "lucide-react";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { quickUpdateContent, type QuickEditPatch } from "@/server-functions/admin-content";
import { cn } from "@/modals/utils";

export type QuickEditKind = "courses" | "blogs" | "products";

export interface QuickEditTarget {
  kind: QuickEditKind;
  /** Mongo id of the record. Nothing is rendered without it. */
  id?: string;
  title?: string;
  price?: number;
  status?: string;
  slug?: string;
}

const statusChoices: Record<QuickEditKind, { value: string; label: string }[]> = {
  courses: [
    { value: "draft", label: "Draft" },
    { value: "private", label: "Private" },
    { value: "published", label: "Published" },
    { value: "unlisted", label: "Unlisted (link only)" },
    { value: "archived", label: "Archived" },
  ],
  blogs: [
    { value: "draft", label: "Draft" },
    { value: "private", label: "Private" },
    { value: "public", label: "Public" },
    { value: "unlisted", label: "Unlisted (link only)" },
  ],
  products: [
    { value: "draft", label: "Draft" },
    { value: "published", label: "Published" },
    { value: "archived", label: "Archived" },
  ],
};

const labels: Record<QuickEditKind, string> = { courses: "course", blogs: "article", products: "product" };

/** These pages keep their own copy of the list, so only a reload shows the saved values. */
const CLIENT_LIST_PAGES = ["/courses", "/products", "/blogs"];

const fullEditorHref = (kind: QuickEditKind, slug: string) => {
  const base = kind === "courses" ? "/admin/add-course" : kind === "blogs" ? "/admin/add-blog" : "/admin/add-product";
  return `${base}?slug=${encodeURIComponent(slug)}`;
};

/** Legacy articles stored "free"/"paid" in status; both mean a public article. */
const normalizeStatus = (kind: QuickEditKind, status?: string) => {
  if (kind === "blogs" && (status === "free" || status === "paid")) return "public";
  if (status) return status;
  // Products created before the status field existed are already public.
  return kind === "products" ? "published" : "draft";
};

/**
 * True only for a signed-in administrator. This just decides whether to render
 * edit controls; the server action checks the role again before saving anything.
 */
export function useIsAdmin() {
  const { data, status } = useSession();
  return status === "authenticated" && data?.user?.role === "admin";
}

/**
 * Pencil button that opens a small dialog to change title, price and visibility
 * without leaving the page. Renders nothing for visitors and students.
 *
 * Place it next to a link, not inside one, so clicks in the dialog cannot
 * navigate the surrounding card.
 */
export default function AdminQuickEdit({
  kind,
  id,
  title = "",
  price = 0,
  status,
  slug,
  className,
}: QuickEditTarget & { className?: string }) {
  const isAdmin = useIsAdmin();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [titleValue, setTitleValue] = useState(title);
  const [priceValue, setPriceValue] = useState(String(price || 0));
  const [statusValue, setStatusValue] = useState(normalizeStatus(kind, status));

  if (!isAdmin || !id) return null;

  const initialStatus = normalizeStatus(kind, status);

  const openDialog = () => {
    setTitleValue(title);
    setPriceValue(String(price || 0));
    setStatusValue(initialStatus);
    setOpen(true);
  };

  const save = () => {
    const nextTitle = titleValue.trim();
    const nextPrice = Number(priceValue);
    if (!nextTitle) {
      toast.error("Title cannot be empty.");
      return;
    }
    if (priceValue.trim() === "" || !Number.isFinite(nextPrice) || nextPrice < 0) {
      toast.error("Enter a valid price (0 for free).");
      return;
    }

    const patch: QuickEditPatch = {};
    if (nextTitle !== title.trim()) patch.title = nextTitle;
    if (nextPrice !== Number(price || 0)) patch.price = nextPrice;
    if (statusValue !== initialStatus) patch.status = statusValue;
    if (!Object.keys(patch).length) {
      setOpen(false);
      return;
    }

    startTransition(async () => {
      try {
        const result = await quickUpdateContent(kind, id, patch);
        if ("error" in result) {
          toast.error(result.error);
          return;
        }
        toast.success("Saved");
        setOpen(false);
        if (CLIENT_LIST_PAGES.includes(window.location.pathname)) window.location.reload();
        else router.refresh();
      } catch {
        toast.error("Could not save. Please try again.");
      }
    });
  };

  return (
    <>
      <button
        type="button"
        aria-label={`Quick edit ${labels[kind]}`}
        title="Quick edit (admin only)"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          openDialog();
        }}
        className={cn(
          "inline-flex h-8 w-8 items-center justify-center rounded-full border bg-background/90 text-foreground shadow-sm backdrop-blur transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className
        )}
      >
        <Pencil size={14} />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md" onClick={(event) => event.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>Quick edit {labels[kind]}</DialogTitle>
            <DialogDescription>Changes go live as soon as you save.</DialogDescription>
          </DialogHeader>

          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <div className="space-y-1.5">
              <label htmlFor={`quick-title-${id}`} className="text-sm font-medium">Title</label>
              <Input
                id={`quick-title-${id}`}
                value={titleValue}
                maxLength={160}
                onChange={(event) => setTitleValue(event.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor={`quick-price-${id}`} className="text-sm font-medium">Price (INR)</label>
                <Input
                  id={`quick-price-${id}`}
                  type="number"
                  min={0}
                  step="1"
                  inputMode="decimal"
                  value={priceValue}
                  onChange={(event) => setPriceValue(event.target.value)}
                />
                <p className="text-[11px] text-muted-foreground">
                  {kind === "products" ? "0 makes it free." : "0 makes it free, above 0 makes it paid."}
                </p>
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`quick-status-${id}`} className="text-sm font-medium">Visibility</label>
                <select
                  id={`quick-status-${id}`}
                  value={statusValue}
                  onChange={(event) => setStatusValue(event.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  {statusChoices[kind].map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <DialogFooter className="gap-2 sm:items-center sm:justify-between sm:space-x-0">
              {slug ? (
                <Link
                  href={fullEditorHref(kind, slug)}
                  className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  <ExternalLink size={13} /> Open full editor
                </Link>
              ) : <span />}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
                <Button type="submit" disabled={pending}>
                  {pending ? <Loader2 size={15} className="animate-spin" /> : null}
                  {pending ? "Saving…" : "Save"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
