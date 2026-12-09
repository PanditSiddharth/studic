import Image from 'next/image';
import Link from 'next/link';
import React from 'react';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { cn } from '@/modals/utils';
import { formatDate } from '@/lib/date';
import AdminQuickEdit, { type QuickEditTarget } from '@/components/admin/quick-edit';

interface IBlogCard {
    title: string;
    image: string;
    slug: string;
    date?: string;
    price?: number;
    description?: string | React.ReactNode;
    component?: React.ReactNode;
    imageClass?: string;
    className?: string;
    className2?: string;
    /** When set, signed-in administrators get a quick-edit button on the card. */
    quickEdit?: QuickEditTarget;
}

// Cards sit in a 1 / 2 / 3 / 4 column grid, so tell the browser how wide the
// image really is instead of letting it download a full-width version.
const CARD_IMAGE_SIZES = '(min-width: 1280px) 300px, (min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw';

export const BlogCard: React.FC<IBlogCard> = ({
    title,
    image,
    slug,
    date,
    description,
    component,
    className,
    className2,
    imageClass,
    quickEdit,
}) => {
    return (
        <Card
            data-study-buddy-item="article"
            data-study-buddy-kind="article"
            data-study-buddy-title={title}
            data-study-buddy-href={slug}
            className={cn('relative overflow-hidden', className)}
        >
            {quickEdit ? <AdminQuickEdit {...quickEdit} className="absolute right-3 top-3 z-10" /> : null}
            <div className="relative w-full h-0 pb-[56.25%]">
                <Image
                    src={image}
                    alt={title}
                    fill
                    sizes={CARD_IMAGE_SIZES}
                    className={cn('object-cover', imageClass)}
                />
            </div>
            <div className={cn('p-6', className2)}>
                <h2 className="text-xl font-bold border-b">{title}</h2>
                {description && typeof description === 'string' ? (
                    <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">
                        {description}
                    </p>
                ) : (
                    description
                )}
                {component ? (
                    component
                ) : (
                    <div className="flex justify-between items-center mt-4">
                        {date && (
                            <span className="text-sm text-muted-foreground">
                                {formatDate(date)}
                            </span>
                        )}
                        <Link href={slug}>
                            <Button variant="secondary">Read More</Button>
                        </Link>
                    </div>
                )}
            </div>
        </Card>
    );
};

export const CourseCard: React.FC<IBlogCard> = ({
    title,
    image,
    slug,
    price,
    description,
    quickEdit,
}) => {
    return (
        <Card
            data-study-buddy-item={slug ? "course" : undefined}
            data-study-buddy-kind="course"
            data-study-buddy-title={title}
            data-study-buddy-href={slug}
            className="relative overflow-hidden  rounded-lg"
        >
            {quickEdit ? <AdminQuickEdit {...quickEdit} className="absolute right-3 top-3 z-10" /> : null}
            <div className="relative w-full h-0 pb-[56.25%]">
                <Image src={image} alt={title} fill sizes={CARD_IMAGE_SIZES} className="object-cover" />
            </div>
            <div className="p-6">
                <h2 className="text-lg font-bold line-clamp-2">{title}</h2>
                {description && (
                    <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">
                        {description}
                    </p>
                )}
                <div className="flex justify-between items-center mt-4">
                    <span className="text-sm font-medium">
                        {price === 0 ? (
                            <span className="text-emerald-600 dark:text-emerald-400">Free</span>
                        ) : (
                            <>₹{price}</>
                        )}
                    </span>
                    <Link href={slug}>
                        <Button variant="secondary">Enroll Now</Button>
                    </Link>
                </div>
            </div>
        </Card>
    );
};
