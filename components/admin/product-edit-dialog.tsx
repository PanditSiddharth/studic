"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ExternalLink, Loader2, X } from "lucide-react";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ImageUpload } from "@/components/product/image-upload";
import { FileUpload } from "@/components/product/file-upload";
import { TagInput } from "@/components/admin/tag-input";
import { getAdminProductBySlug } from "@/server-functions/admin-content";
import { addOrUpdateProducts, type ProductOption } from "@/server-functions/product";
import type { IProduct } from "@/modals/product.model";

type Values = {
  _id: string;
  title: string;
  description: string;
  price: string;
  status: "draft" | "published" | "archived";
  thumbnail: string;
  fileLink: string;
  fileName: string;
  externalLink: string;
  externalLinkLabel: string;
  tags: string[];
};

const isHttpUrl = (value: string) => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

/**
 * Edits a product on top of the current editor, so an admin never has to leave
 * the course (or article) they are working on. Nothing behind it is unmounted,
 * which keeps unsaved changes and the scroll position.
 *
 * It deliberately renders no <form>: it is opened from inside another form and
 * must never submit that one. Saving goes through addOrUpdateProducts, which
 * checks the administrator role on the server.
 */
export default function ProductEditDialog({
  option,
  onClose,
  onSaved,
}: {
  option: ProductOption;
  onClose: () => void;
  onSaved: (option: ProductOption) => void;
}) {
  const [values, setValues] = useState<Values | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getAdminProductBySlug(option.slug)
      .then((result: any) => {
        if (cancelled) return;
        if ("error" in result) {
          setError(String(result.error));
          return;
        }
        setValues({
          _id: String(result._id),
          title: result.title || "",
          description: result.description || "",
          price: String(result.price ?? 0),
          // Products saved before the status field existed are already public.
          status: result.status || "published",
          thumbnail: result.thumbnail || "",
          fileLink: result.fileLink || "",
          fileName: result.fileName || "",
          externalLink: result.externalLink || "",
          externalLinkLabel: result.externalLinkLabel || "",
          tags: Array.isArray(result.tags) ? result.tags : [],
        });
      })
      .catch(() => {
        if (!cancelled) setError("Could not load this product.");
      });
    return () => { cancelled = true; };
  }, [option.slug]);

  const set = <K extends keyof Values>(key: K, value: Values[K]) =>
    setValues((current) => (current ? { ...current, [key]: value } : current));

  const save = async () => {
    if (!values || saving) return;
    const title = values.title.trim();
    const price = Number(values.price);
    const fileLink = values.fileLink.trim();
    const externalLink = values.externalLink.trim();
    if (!title) return void toast.error("Title cannot be empty.");
    if (values.price.trim() === "" || !Number.isFinite(price) || price < 0) return void toast.error("Enter a valid price (0 for free).");
    if (fileLink && !isHttpUrl(fileLink)) return void toast.error("Enter a valid file link.");
    if (externalLink && !isHttpUrl(externalLink)) return void toast.error("Enter a valid video or resource link.");

    setSaving(true);
    try {
      const result = await addOrUpdateProducts({
        _id: values._id,
        title,
        description: values.description,
        price,
        status: values.status,
        thumbnail: values.thumbnail,
        fileLink,
        fileName: values.fileName,
        externalLink,
        externalLinkLabel: values.externalLinkLabel.trim(),
        tags: values.tags,
      } as Partial<IProduct>);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Product updated");
      onSaved({ ...option, title, price, status: values.status, thumbnail: values.thumbnail });
    } catch {
      toast.error("Could not save this product. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={`Edit product ${option.title}`}>
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl border bg-card shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
          <h2 className="truncate text-base font-semibold">Edit product</h2>
          <button type="button" aria-label="Close" onClick={onClose} disabled={saving} className="rounded-md p-1.5 hover:bg-muted">
            <X size={16} />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          {!values && !error ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={15} className="animate-spin" /> Loading…</p>
          ) : null}
          {values ? (
            <>
              <label className="block space-y-1.5 text-sm font-medium">
                Title
                <Input value={values.title} maxLength={160} onChange={(e) => set("title", e.target.value)} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5 text-sm font-medium">
                  Price (INR)
                  <Input type="number" min={0} step={1} value={values.price} onChange={(e) => set("price", e.target.value)} />
                </label>
                <label className="block space-y-1.5 text-sm font-medium">
                  Visibility
                  <select value={values.status} onChange={(e) => set("status", e.target.value as Values["status"])} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                    <option value="draft">Draft</option>
                    <option value="published">Published</option>
                    <option value="archived">Archived</option>
                  </select>
                </label>
              </div>
              <label className="block space-y-1.5 text-sm font-medium">
                Description
                <Textarea rows={4} maxLength={10000} value={values.description} onChange={(e) => set("description", e.target.value)} />
              </label>
              <div className="space-y-1.5">
                <p className="text-sm font-medium">Cover image</p>
                <ImageUpload img_src={values.thumbnail} onChange={(src) => set("thumbnail", src)} />
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-medium">File or product link</p>
                <FileUpload value={values.fileLink} onChange={(src) => { set("fileLink", src); set("fileName", src.split("/").pop()?.split("?")[0] || ""); }} />
                <Input type="url" aria-label="Product link" placeholder="Or paste a link (https://…)" value={values.fileLink} onChange={(e) => { set("fileLink", e.target.value); set("fileName", ""); }} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5 text-sm font-medium">
                  Video / resource URL
                  <Input type="url" value={values.externalLink} onChange={(e) => set("externalLink", e.target.value)} />
                </label>
                <label className="block space-y-1.5 text-sm font-medium">
                  Button label
                  <Input maxLength={40} value={values.externalLinkLabel} onChange={(e) => set("externalLinkLabel", e.target.value)} />
                </label>
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-medium">Tags</p>
                <TagInput value={values.tags} onChange={(tags) => set("tags", tags)} />
              </div>
            </>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 border-t px-5 py-3">
          <Link href={`/admin/add-product?slug=${encodeURIComponent(option.slug)}`} target="_blank" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
            <ExternalLink size={13} /> Full editor (new tab)
          </Link>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="button" onClick={() => void save()} disabled={!values || saving}>
              {saving ? <Loader2 size={15} className="animate-spin" /> : null}
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
