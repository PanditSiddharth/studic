import { IBlog } from "./modals/blog.model";
import { ICourse } from "./modals/course.model";
import { IProduct } from "./modals/product.model";
import { IUser } from "./modals/user.model";

const plainId = (value: any) => value == null ? undefined : String(value);

export const userFilter = (user: any = {}): Partial<IUser> => {
    const { _id, name, email, image, coverImage, profileAccent, role, status, about, phone, username, createdOn, updatedAt }: Partial<IUser> = user;
    return JSON.parse(JSON.stringify({ _id: plainId(_id), name, email, image, coverImage, profileAccent, role, status, about, phone, username, createdOn, updatedAt }));
};

/**
 * Accounts that may create or remove other administrators. The owner account is
 * always included; additional emails can be supplied at runtime via the
 * comma-separated SUPER_ADMIN_EMAILS environment variable.
 */
export const SUPER_ADMIN_EMAILS = ["mynmss3@gmail.com"];

export const isSuperAdminEmail = (email?: string | null): boolean => {
    const normalized = String(email || "").trim().toLowerCase();
    if (!normalized) return false;
    const configured = [...SUPER_ADMIN_EMAILS, ...String(process.env.SUPER_ADMIN_EMAILS || "").split(",")]
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean);
    return configured.includes(normalized);
};

const normalizeCategories = (value: unknown): string[] => {
    if (Array.isArray(value)) return value.map((item) => String(item)).filter(Boolean);
    if (value === null || value === undefined || value === "") return [];
    return [String(value)];
};

export const blogFilter = (blog: any = {}): Partial<IBlog> => {
    const {
        _id, slug, title, status, description, thumbnail, content, tags, category,
        products, author, publishedAt, updatedAt, createdOn, estimatedMinutes,
        course, seoTitle, seoDescription, seoKeywords, ogImage, canonicalUrl, noindex,
        accessType, price, currency, externalLink, externalLinkLabel
    }: Partial<IBlog> = blog;
    return JSON.parse(JSON.stringify({
        _id: plainId(_id), slug, title, status, description, thumbnail, content,
        tags, category: normalizeCategories(category), products, author: plainId(author), publishedAt, updatedAt,
        createdOn, estimatedMinutes, course: plainId(course), seoTitle, seoDescription,
        seoKeywords, ogImage, canonicalUrl, noindex,
        accessType, price, currency, externalLink, externalLinkLabel
    }));
};

/** Legacy blog records may store a single category as a string. */
export const normalizeBlogCategories = (value: unknown) => normalizeCategories(value);

/**
 * Articles created before the separate access field existed used the `status`
 * column for both visibility and price ("free"/"paid"). This resolves both
 * shapes into a single answer.
 */
export const isPaidBlog = (blog: Partial<IBlog> = {}): boolean =>
    blog.accessType === "paid" || blog.status === "paid" || Number(blog.price) > 0;

/** Public listings include public and legacy free/paid articles. Unlisted stays link-only. */
export const isListedBlogStatus = (status?: string) =>
    ["public", "free", "paid"].includes(String(status || ""));

/** Private and draft articles must never be served to visitors. */
export const isHiddenBlogStatus = (status?: string) =>
    status === "private" || status === "draft";

export const courseFilter = (course: any = {}): Partial<ICourse> => {
    const {
        _id, slug, tags, title, status, price, description, highlights, thumbnail, content,
        author, publishedAt, createdOn, updatedAt, accessType, currency, level,
        language, estimatedMinutes, prerequisites, landingPage, products, resourceGroups,
        externalLink, externalLinkLabel,
        seoTitle, seoDescription, seoKeywords, ogImage, canonicalUrl, noindex
    }: Partial<ICourse> = course;
    return JSON.parse(JSON.stringify({
        _id: plainId(_id), slug, title, status, tags, price, description, highlights, thumbnail,
        content, author: plainId(author), publishedAt, createdOn, updatedAt,
        accessType, currency, level, language, estimatedMinutes, prerequisites, landingPage, products,
        resourceGroups, externalLink, externalLinkLabel,
        seoTitle, seoDescription, seoKeywords, ogImage, canonicalUrl, noindex
    }));
};

export const productFilter = (product: any = {}, str?: any): Partial<IProduct> => {
    // Mongoose documents expose fields through getters, so spreading the document
    // itself would drop `_id`, `title`, etc. Convert it to a plain object first.
    const source = product && typeof product.toObject === "function" ? product.toObject() : product;
    const copy = { ...source };
    str = str?.trim();
    if (str && str.includes("!")) {
        str = str.replace("!", "");
        for (const field of str.split(" ")) copy[field] = undefined;
    } else if (str) {
        const fields = str.split(" ").filter(Boolean);
        const selected: Record<string, unknown> = {};
        for (const field of fields) selected[field] = copy[field];
        Object.assign(copy, selected);
    }
    const {
        _id, slug, title, price, description, thumbnail, tags, fileLink,
        publishedAt, status, currency, fileName, fileSize, mimeType,
        downloadLimit, createdOn, updatedAt, externalLink, externalLinkLabel,
        seoTitle, seoDescription, seoKeywords, ogImage, canonicalUrl, noindex
    }: Partial<IProduct> = copy;
    return JSON.parse(JSON.stringify({
        _id: plainId(_id), slug, title, price, description, thumbnail, tags,
        fileLink, publishedAt, status, currency, fileName,
        fileSize, mimeType, downloadLimit, createdOn, updatedAt, externalLink, externalLinkLabel,
        seoTitle, seoDescription, seoKeywords, ogImage, canonicalUrl, noindex
    }));
};

export const err = <T>(error: any, tp?: "m" | "f", e?: { ret: T }) => {
    if (!tp || tp === "f") console.error(error);
    else if (tp === "m") console.error(error?.message);
    return e?.ret as T;
};
