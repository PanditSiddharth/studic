"use client";

import { useEffect, useState } from "react";
import { Bell, BellPlus, Loader2 } from "lucide-react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { getMyFollows, toggleFollow } from "@/server-functions/notifications";
import { cn } from "@/modals/utils";

type FollowType = "course" | "category" | "product";

export default function FollowButton({
  type,
  targetId,
  label,
  className,
}: {
  type: FollowType;
  targetId: string;
  label?: string;
  className?: string;
}) {
  const { status } = useSession();
  const router = useRouter();
  const [following, setFollowing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status !== "authenticated" || !targetId) return;
    let cancelled = false;
    void getMyFollows().then((result) => {
      if (cancelled) return;
      if (result && "follows" in result) {
        setFollowing(result.follows.some((follow: any) => follow.type === type && follow.targetId === targetId));
      }
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [status, type, targetId]);

  if (status !== "authenticated") {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn("gap-2", className)}
        onClick={() => router.push(`/auth?callbackUrl=${encodeURIComponent(window.location.pathname)}`)}
      >
        <BellPlus size={15} /> Follow updates
      </Button>
    );
  }

  const handleToggle = async () => {
    setBusy(true);
    try {
      const result = await toggleFollow({ type, targetId, label });
      if (result && "error" in result) {
        toast.error(result.error);
        return;
      }
      if (result && "following" in result) {
        setFollowing(Boolean(result.following));
        toast.success(result.following ? "You are now following updates" : "Unfollowed");
      }
    } catch {
      toast.error("Could not update follow status");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      type="button"
      variant={following ? "secondary" : "outline"}
      size="sm"
      className={cn("gap-2", className)}
      onClick={handleToggle}
      disabled={busy || !loaded}
    >
      {busy ? <Loader2 size={15} className="animate-spin" /> : following ? <Bell size={15} /> : <BellPlus size={15} />}
      {following ? "Following" : "Follow updates"}
    </Button>
  );
}
