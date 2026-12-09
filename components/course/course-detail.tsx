"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "react-toastify";
import MarkdownPreview from "@uiw/react-markdown-preview";
import { useTheme } from "next-themes";
import {
  ArrowLeft, BadgeCheck, BookOpen, ChevronRight, Clock3, Download, ExternalLink, Globe2,
  Layers, Loader2, Lock, Package, PlayCircle, ShieldCheck, Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { getCourse } from "@/server-functions/course";
import { getItemAccess, startCheckout } from "@/server-functions/library";
import { openRazorpayCheckout } from "@/lib/razorpay-checkout";
import type { ICourse } from "@/modals/course.model";
import { formatPrice } from "@/components/product/product-card";
import { cn } from "@/modals/utils";
import FollowButton from "@/components/notifications/follow-button";
import AdminQuickEdit from "@/components/admin/quick-edit";

type Access = { signedIn: boolean; owned: boolean; enrolled: boolean; orderStatus: string | null; orderId: string | null; progressPercent: number };

const levelLabels: Record<string, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  "all-levels": "All levels",
};

const descriptionHeadings = new Set([
  "topics covered",
  "who should enroll?",
  "learning objectives",
  "course information",
  "important note",
]);

function getDescriptionParagraphs(description: string) {
  return description
    .replace(/\r\n?/g, "\n")
    .replace(/\s+(Topics Covered)\b/i, "\n\n$1\n\n")
    .trim()
    .split(/\n\s*\n/)
    .flatMap((block) =>
      block
        .split(/\n+/)
        .flatMap((line) => line.split(/(?<=[.!?])\s+(?=[A-Z0-9])/))
        .map((paragraph) => paragraph.trim())
        .filter(Boolean)
    );
}

const resourceGridClass = "grid gap-3 sm:grid-cols-2 xl:grid-cols-3";

function ResourceCard({ product, owned }: { product: any; owned: boolean }) {
  const productIsFree = !Number(product.price);
  const canDownload = Boolean(owned) && Boolean(product._id);
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
      <div className="relative aspect-video w-full overflow-hidden bg-muted">
        {product.thumbnail ? (
          <Image src={product.thumbnail} alt={product.title || ""} fill sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw" className="object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground"><Package size={18} /></div>
        )}
        <AdminQuickEdit
          kind="products"
          id={product._id ? String(product._id) : undefined}
          title={product.title}
          price={product.price}
          status={product.status}
          slug={product.slug}
          className="absolute right-2 top-2 z-10"
        />
      </div>
      <div className="flex flex-1 flex-col p-3">
        <Link href={`/product/${product.slug}`} className="line-clamp-2 min-h-10 text-sm font-semibold leading-5 hover:text-primary">
          {product.title}
        </Link>
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            {productIsFree ? (
              <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.5 font-medium text-emerald-600 dark:text-emerald-400">Free</span>
            ) : owned ? (
              <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.5 font-medium text-emerald-600 dark:text-emerald-400">Included</span>
            ) : (
              <span>{formatPrice(product.price, product.currency)}</span>
            )}
          </p>
          {canDownload ? (
            <Button asChild size="sm" className="shrink-0 gap-1.5">
              <a href={`/api/download/${product._id}`}><Download size={13} /> Download</a>
            </Button>
          ) : (
            <Button asChild size="sm" variant="outline" className="shrink-0">
              <Link href={`/product/${product.slug}`}>{productIsFree ? "Get free" : "Buy"}</Link>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CourseDetail({
  slug,
  initialCourse,
  initialAccess,
}: {
  slug: string;
  initialCourse: Partial<ICourse>;
  initialAccess: Access | null;
}) {
  const { theme, systemTheme } = useTheme();
  // The theme is only known in the browser, so the first render must match the server.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const router = useRouter();
  const pathname = usePathname();
  const [course, setCourse] = useState<Partial<ICourse> | null>(initialCourse);
  const [access, setAccess] = useState<Access | null>(initialAccess);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const applyCourseResult = useCallback(async (result: Awaited<ReturnType<typeof getCourse>>) => {
    if ("error" in result) {
      setError(result.error);
      setCourse(null);
      return;
    }
    setCourse(result);
    setError(null);
    if (result._id) {
      const state = await getItemAccess({ courseId: String(result._id) });
      setAccess(state);
    }
  }, []);

  const load = useCallback(async () => {
    const result = await getCourse({ slug, blogs: true, products: true });
    await applyCourseResult(result);
  }, [slug, applyCourseResult]);

  // The server re-renders this page after an admin quick edit (router.refresh),
  // which hands down a fresh initialCourse. Keep the local copy in step with it.
  useEffect(() => {
    setCourse(initialCourse);
    setError(null);
  }, [initialCourse]);

  const enroll = async () => {
    if (!course?._id) return;
    if (!access?.signedIn) {
      router.push(`/auth?callbackUrl=${encodeURIComponent(pathname)}`);
      return;
    }
    setBusy(true);
    try {
      if (!isFree) {
        const paid = await openRazorpayCheckout("course", String(course._id));
        if (paid) {
          toast.success("Payment confirmed. You are enrolled.");
          await load();
          router.refresh();
        } else {
          toast.info("Payment was cancelled.");
        }
        return;
      }

      const result = await startCheckout({ courseId: String(course._id) });
      if (result.error) {
        if (result.requiresAuth) {
          router.push(`/auth?callbackUrl=${encodeURIComponent(pathname)}`);
          return;
        }
        toast.error(result.error);
        return;
      }
      if (result.status === "granted") {
        toast.success(result.free ? "You are enrolled — start with the first lesson." : "Payment confirmed. Enjoy the course!");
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

  const asideRef = useRef<HTMLElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [mouseSide, setMouseSide] = useState<"left" | "right">("left");

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const onMove = (e: MouseEvent) => {
      const aside = asideRef.current;
      if (!aside) return;
      const r = aside.getBoundingClientRect();
      setMouseSide(e.clientX < r.right ? "left" : "right");
    };
    wrapper.addEventListener("mousemove", onMove);
    return () => wrapper.removeEventListener("mousemove", onMove);
  }, []);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const onWheel = (e: WheelEvent) => {
      const left = asideRef.current;
      const right = sectionRef.current;
      if (!left || !right) return;
      const down = e.deltaY > 0;
      const first = mouseSide === "left" ? left : right;
      const second = mouseSide === "left" ? right : left;
      const canScroll = (el: HTMLElement) =>
        down ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0;
      if (canScroll(first)) {
        first.scrollTop += e.deltaY;
        e.preventDefault();
      } else if (canScroll(second)) {
        second.scrollTop += e.deltaY;
        e.preventDefault();
      }
    };
    wrapper.addEventListener("wheel", onWheel, { passive: false });
    return () => wrapper.removeEventListener("wheel", onWheel);
  }, [mouseSide]);

  if (error || !course) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-lg flex-col items-center justify-center px-4 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground"><BookOpen size={22} /></span>
        <h1 className="mt-4 text-xl font-semibold">Course unavailable</h1>
        <p className="mt-1 text-sm text-muted-foreground">{error || "This course may have been unpublished."}</p>
        <Button asChild variant="outline" className="mt-5"><Link href="/courses"><ArrowLeft size={15} /> All courses</Link></Button>
      </div>
    );
  }

  const lessons = (Array.isArray(course.content) ? course.content : []) as any[];
  const isProduct = (item: any) => item && typeof item === "object" && item.slug;
  const resourceGroups = (Array.isArray(course.resourceGroups) ? course.resourceGroups : [])
    .map((group: any) => ({
      title: String(group?.title || "").trim() || "Resources",
      products: (Array.isArray(group?.products) ? group.products : []).filter(isProduct) as any[],
    }))
    .filter((group) => group.products.length > 0);
  const groupedIds = new Set(resourceGroups.flatMap((group) => group.products.map((product: any) => String(product._id || product.slug))));
  const flatProducts = (Array.isArray(course.products) ? course.products : []).filter(isProduct) as any[];
  const bundledProducts = Array.from(
    new Map(
      [...flatProducts, ...resourceGroups.flatMap((group) => group.products)].map((product: any) => [
        String(product._id || product.slug),
        product,
      ])
    ).values()
  );
  const ungroupedResources = resourceGroups.length
    ? bundledProducts.filter((product: any) => !groupedIds.has(String(product._id || product.slug)))
    : bundledProducts;
  const lockedLessonCount = lessons.filter((lesson: any) =>
    lesson?.accessType === "paid" || lesson?.status === "paid" || Number(lesson?.price) > 0
  ).length;
  const showLessonsArea = lessons.length > 0 || bundledProducts.length === 0;
  const isFree = course.accessType === "free" || !Number(course.price);
  const minutes = Number(course.estimatedMinutes || 0);
  const duration = minutes >= 60 ? `${Math.round(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ""}` : minutes ? `${minutes}m` : null;
  const owned = Boolean(access?.owned);
  const pending = access?.orderStatus === "pending";
  const needsPurchase = !isFree && !owned;
  const highlights = String(course.highlights || "").trim();
  const currentTheme = theme === "system" ? systemTheme : theme;
  const colorMode = mounted && ["dark", "blue", "purple", "aqua"].includes(currentTheme || "") ? "dark" : "light";
  const courseDescription = String(course.description || "").trim();
  const descriptionPreview = courseDescription.replace(/\s+/g, " ");
  const descriptionParagraphs = getDescriptionParagraphs(courseDescription);
  const openPurchase = () => {
    document.getElementById("course-access")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/courses" className="hover:text-foreground">Courses</Link>
        <span>/</span>
        <span className="line-clamp-1 max-w-[60vw] text-foreground">{course.title}</span>
      </nav>

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:items-start xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <aside className="overflow-hidden rounded-2xl border bg-card lg:sticky lg:top-20">
          <div className="relative aspect-video bg-muted">
            {course.thumbnail ? (
              <Image src={course.thumbnail} alt={course.title || "Course cover"} fill sizes="(max-width: 1024px) 100vw, 340px" className="object-cover" priority />
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground"><BookOpen size={30} /></div>
            )}
            {owned && (
              <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-emerald-500/90 px-2.5 py-1 text-[11px] font-semibold text-white">
                <BadgeCheck size={12} /> Enrolled
              </span>
            )}
            <AdminQuickEdit
              kind="courses"
              id={course._id ? String(course._id) : undefined}
              title={course.title}
              price={course.price}
              status={course.status}
              slug={course.slug}
              className="absolute left-3 top-3 z-10"
            />
          </div>

          <div className="space-y-4 p-5">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">Course</p>
              <h1 className="mt-1 text-lg font-semibold leading-6">{course.title}</h1>
            </div>

            <div className="border-t pt-4" id="course-access">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Access</p>
                  <p className="mt-0.5 text-xl font-semibold">{isFree ? "Free" : formatPrice(course.price, course.currency)}</p>
                </div>
                {pending && !owned && (
                  <span className="rounded-full bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">Order pending</span>
                )}
                <div className="shrink-0">
                  {owned ? (
                    <Button asChild className="gap-2">
                      <a href="#course-content"><PlayCircle size={16} /> Continue</a>
                    </Button>
                  ) : (
                    <Button className="gap-2" onClick={enroll} disabled={busy || (pending && isFree)}>
                      {busy ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                      {isFree ? pending ? "Awaiting" : "Enroll free" : pending ? "Pay now" : "Buy course"}
                    </Button>
                  )}
                </div>
              </div>
            </div>
            {courseDescription && (
              <Dialog>
                <div>
                  <p className="line-clamp-3 text-sm leading-6 text-muted-foreground">{descriptionPreview}</p>
                  {descriptionPreview.length > 180 && (
                    <DialogTrigger asChild>
                      <button type="button" className="mt-1 text-sm font-medium text-primary hover:underline">
                        Read more
                      </button>
                    </DialogTrigger>
                  )}
                </div>
                <DialogContent className="max-h-[85vh] w-[calc(100vw-2rem)] max-w-2xl overflow-hidden sm:w-full">
                  <DialogHeader>
                    <DialogTitle>{course.title} — Course description</DialogTitle>
                    <DialogDescription>Full course overview and topics.</DialogDescription>
                  </DialogHeader>
                  <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-2 text-sm leading-7 text-muted-foreground">
                    {descriptionParagraphs.map((paragraph, index) => (
                      descriptionHeadings.has(paragraph.toLowerCase()) ? (
                        <h3 key={index} className="pt-2 font-semibold text-foreground">{paragraph}</h3>
                      ) : (
                        <p key={index} className="whitespace-pre-wrap">{paragraph}</p>
                      )
                    ))}
                  </div>
                </DialogContent>
              </Dialog>
            )}

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border bg-muted/30 px-3 py-2">
                <p className="text-muted-foreground">Lessons</p>
                <p className="mt-0.5 font-medium">{lessons.length}</p>
              </div>
              <div className="rounded-lg border bg-muted/30 px-3 py-2">
                <p className="text-muted-foreground">Resources</p>
                <p className="mt-0.5 font-medium">{bundledProducts.length}</p>
              </div>
              <div className="rounded-lg border bg-muted/30 px-3 py-2">
                <p className="text-muted-foreground">Level</p>
                <p className="mt-0.5 font-medium">{course.level ? levelLabels[course.level] || course.level : "All levels"}</p>
              </div>
              <div className="rounded-lg border bg-muted/30 px-3 py-2">
                <p className="text-muted-foreground">Duration</p>
                <p className="mt-0.5 flex items-center gap-1 font-medium">{duration ? <><Clock3 size={12} /> {duration}</> : "Self paced"}</p>
              </div>
              <div className="col-span-2 rounded-lg border bg-muted/30 px-3 py-2">
                <p className="text-muted-foreground">Language</p>
                <p className="mt-0.5 flex items-center gap-1 font-medium"><Globe2 size={12} /> {course.language || "English"}</p>
              </div>
            </div>

            {course._id ? (
              <div className="mt-3">
                <FollowButton type="course" targetId={String(course._id)} label={String(course.title || "")} />
              </div>
            ) : null}

            {course.externalLink ? (
              <Button asChild variant="outline" className="mt-2 w-full gap-2">
                <a href={course.externalLink} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={15} /> {course.externalLinkLabel || "Playlist"}
                </a>
              </Button>
            ) : null}

            {owned && access?.progressPercent ? (
              <div className="mt-3">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Progress</span><span>{access.progressPercent}%</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${access.progressPercent}%` }} />
                </div>
              </div>
            ) : null}

            {course.tags?.length ? (
              <div className="flex flex-wrap gap-1.5 border-t pt-4">
                {course.tags.slice(0, 6).map((tag) => (
                  <span key={tag} className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">{tag}</span>
                ))}
              </div>
            ) : null}
          </div>
        </aside>

        <section id="course-content" className="min-w-0">
          {highlights && (
            <div className="mb-6 rounded-2xl border border-primary/20 bg-primary/5 p-4 sm:p-5">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <Sparkles size={16} className="text-primary" />
                <span>Course highlights</span>
              </div>
              <MarkdownPreview
                source={highlights}
                wrapperElement={{ "data-color-mode": colorMode }}
                className={cn(
                  "course-highlights max-w-none bg-transparent text-sm leading-6",
                  "[&_h1]:!mb-3 [&_h1]:!mt-0 [&_h1]:!text-xl [&_h1]:!font-semibold [&_h1]:!leading-tight",
                  "[&_h2]:!mb-2 [&_h2]:!mt-5 [&_h2]:!border-0 [&_h2]:!pb-0 [&_h2]:!text-lg [&_h2]:!font-semibold",
                  "[&_h3]:!mb-2 [&_h3]:!mt-4 [&_h3]:!text-base [&_h3]:!font-semibold",
                  "[&_h1]:!text-foreground [&_h1_a]:!text-foreground [&_h2]:!text-foreground [&_h2_a]:!text-foreground [&_h3]:!text-foreground [&_h3_a]:!text-foreground",
                  "[&_p]:!mb-3 [&_p]:!leading-6 [&_ul]:!my-2 [&_ol]:!my-2",
                  "[&_a.anchor]:!hidden"
                )}
                style={{ backgroundColor: "transparent", color: "hsl(var(--foreground))" }}
              />
            </div>
          )}

          {showLessonsArea && (
            <>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
                    <Sparkles size={12} /> Course
                  </p>
                  <h2 className="mt-1 text-xl font-semibold tracking-tight">Course content</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {lessons.length} lesson{lessons.length === 1 ? "" : "s"} in order — follow them at your own pace.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 px-2.5 py-1 text-[11px] text-muted-foreground">
                  <Layers size={12} /> {lessons.length} lessons
                </span>
              </div>

              {lessons.length === 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed bg-muted/20 px-6 py-12 text-center">
                  <BookOpen size={24} className="mx-auto text-muted-foreground" />
                  <p className="mt-3 font-medium">Lessons are on the way</p>
                  <p className="mt-1 text-sm text-muted-foreground">This course is still being assembled.</p>
                </div>
              ) : (
                <ol className="mt-4 space-y-2">
                  {lessons.map((lesson, index) => {
                    const lessonIsPaid = lesson?.accessType === "paid" || lesson?.status === "paid" || Number(lesson?.price) > 0;
                    const lessonLocked = lessonIsPaid && !owned;
                    const rowClassName = cn(
                      "group flex w-full items-stretch gap-3 rounded-xl border bg-card p-2.5 text-left transition-colors hover:border-primary/30 hover:bg-muted/40",
                      index === 0 && !lessonLocked && "border-primary/20",
                      lessonLocked && "hover:border-primary/30"
                    );
                    const rowContent = (
                      <>
                        <span className="flex w-7 shrink-0 items-center justify-center text-xs font-medium text-muted-foreground">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-muted sm:w-36">
                          {lesson?.thumbnail ? (
                            <Image src={lesson.thumbnail} alt={lesson.title || ""} fill sizes="144px" className="object-cover" />
                          ) : (
                            <div className="flex h-full items-center justify-center text-muted-foreground"><PlayCircle size={18} /></div>
                          )}
                          {lessonLocked ? (
                            <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-white">
                              <Lock size={18} />
                            </span>
                          ) : (
                            <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition-all group-hover:bg-black/30 group-hover:opacity-100">
                              <PlayCircle size={22} />
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 py-0.5">
                          <p className="line-clamp-2 text-sm font-medium leading-5 group-hover:text-primary">{lesson?.title || "Untitled lesson"}</p>
                          {lesson?.description && <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{lesson.description}</p>}
                          <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                            {lessonLocked ? <><Lock size={10} /> {lessonIsPaid && !needsPurchase ? "Paid article" : "Unlock with purchase"}</> : index === 0 ? "Start here" : "Lesson"} <ChevronRight size={11} />
                          </p>
                        </div>
                      </>
                    );

                    return (
                      <li key={String(lesson?._id || index)} className="relative">
                        {lessonLocked ? (
                          <button type="button" onClick={openPurchase} className={rowClassName}>
                            {rowContent}
                          </button>
                        ) : (
                          <Link href={`/course/${course.slug}/${lesson.slug}`} className={rowClassName}>
                            {rowContent}
                          </Link>
                        )}
                        <AdminQuickEdit
                          kind="blogs"
                          id={lesson?._id ? String(lesson._id) : undefined}
                          title={lesson?.title}
                          price={lesson?.price}
                          status={lesson?.status}
                          slug={lesson?.slug}
                          className="absolute right-3 top-3 z-10"
                        />
                      </li>
                    );
                  })}
                </ol>
              )}

              {needsPurchase && lockedLessonCount > 0 && (
                <div className="mt-5 flex items-start gap-2 rounded-xl border border-dashed bg-muted/20 px-4 py-3 text-xs leading-5 text-muted-foreground">
                  <Lock size={14} className="mt-0.5 shrink-0" />
                  <p>Purchase this course to unlock {lockedLessonCount} lesson{lockedLessonCount === 1 ? "" : "s"} and keep it in your library.</p>
                </div>
              )}
              {!needsPurchase && !owned && lessons.length > 0 && (
                <div className="mt-5 flex items-start gap-2 rounded-xl border border-dashed bg-muted/20 px-4 py-3 text-xs leading-5 text-muted-foreground">
                  <Lock size={14} className="mt-0.5 shrink-0" />
                  <p>Enroll to track your progress through every lesson and keep this course in your library.</p>
                </div>
              )}
            </>
          )}

          {bundledProducts.length > 0 && (
            <div className={lessons.length > 0 ? "mt-10 border-t pt-7" : "pt-0"}>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
                    <Package size={12} /> Included downloads
                  </p>
                  <h2 className="mt-1 text-xl font-semibold tracking-tight">Resources bundled with this course</h2>
                  <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                    Free files are open to everyone. Paid files unlock with enrollment or can be bought separately.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 px-2.5 py-1 text-[11px] text-muted-foreground">
                  <Package size={12} /> {bundledProducts.length} resource{bundledProducts.length === 1 ? "" : "s"}
                </span>
              </div>

              {resourceGroups.length > 0 ? (
                <div className="space-y-8">
                  {resourceGroups.map((group, index) => (
                    <div key={`${group.title}-${index}`}>
                      <h3 className="mb-3 text-base font-semibold tracking-tight">{group.title}</h3>
                      <div className={resourceGridClass}>
                        {group.products.map((product: any) => <ResourceCard key={String(product._id || product.slug)} product={product} owned={owned} />)}
                      </div>
                    </div>
                  ))}
                  {ungroupedResources.length > 0 && (
                    <div>
                      <h3 className="mb-3 text-base font-semibold tracking-tight">More resources</h3>
                      <div className={resourceGridClass}>
                        {ungroupedResources.map((product: any) => <ResourceCard key={String(product._id || product.slug)} product={product} owned={owned} />)}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className={cn(resourceGridClass, "mt-4")}>
                  {bundledProducts.map((product: any) => <ResourceCard key={String(product._id || product.slug)} product={product} owned={owned} />)}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
