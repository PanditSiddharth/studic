"use client";
import type { ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

function AddRootPage({ children }: { children: ReactNode }) {
    const router = useRouter();
    const pathname = usePathname()
    const handleTabChange = (value: string) => {
        const routes = {
            products: "/admin/products",
            blogs: "/admin/blogs",
            courses: "/admin/courses",
            users: "/admin/users"
        }
        router.push(routes[value as "products"]);
    };

    return (
        <div className="w-full min-w-0">
            <Tabs defaultValue={pathname?.split("/")[2]?.split("?")[0]} value={pathname?.split("/")[2]?.split("?")[0]} onValueChange={handleTabChange} className="w-full max-w-[400px] px-3 pt-3 sm:px-0 sm:pt-0">
                <TabsList className="grid w-full grid-cols-4">
                    <TabsTrigger value="products" className="px-1 text-xs sm:text-sm">Products</TabsTrigger>
                    <TabsTrigger value="blogs" className="px-1 text-xs sm:text-sm">Blogs</TabsTrigger>
                    <TabsTrigger value="courses" className="px-1 text-xs sm:text-sm">Courses</TabsTrigger>
                    <TabsTrigger value="users" className="px-1 text-xs sm:text-sm">Users</TabsTrigger>
                </TabsList>

            </Tabs>
            <div className="w-full flex md:flex-row flex-col gap-4 [&>*]:min-w-0 [&>*]:flex-1">
                {children}
            </div>
        </div>
    );
}

export default AddRootPage;
