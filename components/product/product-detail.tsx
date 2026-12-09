"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import MarkdownPreview from "@uiw/react-markdown-preview";
import rehypeHighlight from "rehype-highlight";
import { toast } from "react-toastify";
import {
  ArrowLeft, BadgeCheck, Check, Clock, Copy, Download, ExternalLink, FileBox, FileText,
  Loader2, PackageOpen, ShieldCheck, Tag,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import ProductCard, { formatPrice } from "@/components/product/product-card";
import { getPublishedProduct } from "@/server-functions/product";
import { startCheckout } from "@/server-functions/library";
import { openRazorpayCheckout } from "@/lib/razorpay-checkout";
import type { IProduct } from "@/modals/product.model";
import { cn } from "@/modals/utils";
import FollowButton from "@/components/notifications/follow-button";
import AdminQuickEdit from "@/components/admin/quick-edit";
import "@/components/themes/codetheme.css";

type Access = { signedIn: boolean; owned: boolean; enrolled: boolean; orderStatus: string | null; orderId: string | null; progressPercent: number };
type DetailData = { product: Partial<IProduct>; access: Access; related: Partial<IProduct>[] };

const formatBytes = (bytes?: number) => {
  if (!bytes || bytes <= 0) return null;
  const units = ["B", "KB", "MB", "GB"];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exponent);
  return `${value >= 10 || exponent === 0 ? Math.round(value) : value.toFixed(1)} ${units[exponent]}`;
};

export default function ProductDetail({ slug, initialData }: { slug: string; initialData: DetailData }) {
  const router = useRouter();
  const pathname = usePathname();
  const { theme, systemTheme } = useTheme();
  const [data, setData] = useState<DetailData | null>(initialData);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  // The theme is only known in the browser, so the server HTML always renders
  // "light". Switching after mount avoids a hydration mismatch.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // The server re-renders this page after an admin quick edit (router.refresh),
  // which hands down fresh data. Keep the local copy in step with it.
  useEffect(() => {
    setData(initialData);
    setError(null);
  }, [initialData]);

  const colorMode = mounted && ["dark", "blue"].includes((theme === "system" ? systemTheme : theme) as string) ? "dark" : "light";

  const applyProductResult = useCallback((result: Awaited<ReturnType<typeof getPublishedProduct>>) => {
    if ("error" in result) {
      setError(result.error);
      setData(null);
      return;
    }
    setData({ product: result.product as DetailData["product"], access: result.access as Access, related: result.related as Partial<IProduct>[] });
    setError(null);
  }, []);

  const load = useCallback(async () => {
    const result = await getPublishedProduct(slug);
    applyProductResult(result);
  }, [slug, applyProductResult]);

  const claim = async () => {
    if (!data?.product._id) return;
    if (!data.access.signedIn) {
      router.push(`/auth?callbackUrl=${encodeURIComponent(pathname)}`);
      return;
    }
    setBusy(true);
    try {
      if (!isFree) {
        const paid = await openRazorpayCheckout("product", String(data.product._id));
        if (paid) {
          toast.success("Payment confirmed. The product is in your library.");
          await load();
          router.refresh();
        } else {
          toast.info("Payment was cancelled.");
        }
        return;
      }

      const result = await startCheckout({ productId: String(data.product._id) });
      if (result.error) {
        if (result.requiresAuth) {
          router.push(`/auth?callbackUrl=${encodeURIComponent(pathname)}`);
          return;
        }
        toast.error(result.error);
        return;
      }
      if (result.status === "granted") {
        toast.success(result.free ? "Added to your library — download it any time." : "Payment confirmed");
      } else if (result.status === "pending") {
        toast.info(result.message || "Order saved and pending confirmation.");
      }
      await load();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start checkout.");
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      toast.success("Link copied");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Could not copy the link");
    }
  };

  if (error || !data) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-lg flex-col items-center justify-center px-4 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground"><PackageOpen size={22} /></span>
        <h1 className="mt-4 text-xl font-semibold">Product unavailable</h1>
        <p className="mt-1 text-sm text-muted-foreground">{error || "This product may have been unpublished."}</p>
        <Button asChild variant="outline" className="mt-5"><Link href="/products"><ArrowLeft size={15} /> All products</Link></Button>
      </div>
    );
  }

  const { product, access, related } = data;
  const isFree = !Number(product.price);
  const isPending = access.orderStatus === "pending";
  const known = access.owned;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8" data-color-mode={colorMode}>
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/products" className="hover:text-foreground">Products</Link>
        <span>/</span>
        <span className="line-clamp-1 max-w-[60vw] text-foreground">{product.title}</span>
      </nav>

      <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_360px] lg:items-start">
        <div className="min-w-0 space-y-6">
          <div className="relative overflow-hidden rounded-2xl border bg-muted">
            {product.thumbnail ? (
              <Image src={product.thumbnail} alt={product.title || ""} width={1280} height={720} unoptimized className="aspect-[16/9] w-full object-cover" />
            ) : (
              <div className="flex aspect-[16/9] items-center justify-center text-muted-foreground"><FileBox size={36} /></div>
            )}
            <AdminQuickEdit
              kind="products"
              id={product._id ? String(product._id) : undefined}
              title={product.title}
              price={product.price}
              status={product.status}
              slug={product.slug}
              className="absolute right-3 top-3 z-10"
            />
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn(
                "rounded-full px-2.5 py-1 text-[11px] font-semibold",
                isFree ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-primary/10 text-primary"
              )}>
                {isFree ? "Free resource" : formatPrice(product.price, product.currency)}
              </span>
              {product.tags?.map((tag) => (
                <span key={tag} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">
                  <Tag size={10} /> {tag}
                </span>
              ))}
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">{product.title}</h1>
            {product.description && (
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{product.description}</p>
            )}
          </div>

          <section className="rounded-2xl border bg-card">
            <div className="border-b px-5 py-3">
              <h2 className="text-sm font-semibold">About this product</h2>
            </div>
            <MarkdownPreview
              source={product.description || "_No extra details have been added yet._"}
              rehypePlugins={[rehypeHighlight]}
              style={{ backgroundColor: "transparent" }}
              className="max-w-none rounded-b-2xl p-4 sm:p-5"
            />
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20">
          <div className="rounded-2xl border bg-card p-5 shadow-sm">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground">Price</p>
                <p className="mt-1 text-2xl font-semibold">{isFree ? "Free" : formatPrice(product.price, product.currency)}</p>
              </div>
              {known ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  <BadgeCheck size={13} /> Owned
                </span>
              ) : isPending ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  <Clock size={13} /> Pending
                </span>
              ) : null}
            </div>

            <div className="mt-5 space-y-2">
              {known ? (
                <>
                  <Button asChild className="h-11 w-full gap-2">
                    <a href={`/api/download/${product._id}`}>
                      <Download size={16} /> Download file
                    </a>
                  </Button>
                  <p className="text-center text-[11px] text-muted-foreground">
                    Saved in your library. {product.fileName ? `File: ${product.fileName}` : ""}
                  </p>
                </>
              ) : (
                <Button className="h-11 w-full gap-2" onClick={claim} disabled={busy}>
                  {busy ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                  {isFree ? isPending ? "Order pending" : "Get it free" : isPending ? "Pay now" : "Buy now"}
                </Button>
              )}
              {isPending && !known && (
                <p className="text-center text-[11px] leading-4 text-muted-foreground">
                  Previous order <span className="font-medium text-foreground">{access.orderId}</span> is still pending.
                </p>
              )}
              {!access.signedIn && (
                <p className="text-center text-[11px] text-muted-foreground">Sign in to claim or buy this resource.</p>
              )}
              {data?.product?._id ? (
                <div className="pt-1">
                  <FollowButton type="product" targetId={String(data.product._id)} label={String(data.product.title || "")} />
                </div>
              ) : null}
            </div>

            <div className="mt-5 space-y-2.5 border-t pt-4 text-xs text-muted-foreground">
              {product.fileName && (
                <p className="flex items-center gap-2"><FileText size={13} /> {product.fileName}</p>
              )}
              {formatBytes(product.fileSize) && (
                <p className="flex items-center gap-2"><FileBox size={13} /> {formatBytes(product.fileSize)}</p>
              )}
              <p className="flex items-center gap-2"><Check size={13} /> Added to your library instantly</p>
              {product.downloadLimit ? <p className="flex items-center gap-2"><Download size={13} /> Download limit: {product.downloadLimit}</p> : null}
            </div>

            <Button type="button" variant="outline" className="mt-4 w-full gap-2" onClick={copyLink}>
              {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Link copied" : "Share product"}
            </Button>
            {product.externalLink ? (
              <Button asChild type="button" variant="outline" className="mt-2 w-full gap-2">
                <a href={product.externalLink} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={15} /> {product.externalLinkLabel || "Video"}
                </a>
              </Button>
            ) : null}
          </div>

        </aside>
      </div>

      {related.length > 0 && (
        <section className="mt-12 border-t pt-8">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">More resources</h2>
              <p className="mt-1 text-sm text-muted-foreground">Related downloads from the same catalogue.</p>
            </div>
            <Button asChild variant="ghost" size="sm"><Link href="/products">View all</Link></Button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((item) => <ProductCard key={String(item._id || item.slug)} product={item} />)}
          </div>
        </section>
      )}
    </div>
  );
}
