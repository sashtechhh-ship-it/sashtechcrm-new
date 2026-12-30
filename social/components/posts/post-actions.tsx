"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Pencil, RotateCcw, Trash2, Wrench } from "lucide-react";
import { Button } from "@/social/components/ui/button";
import { deletePost, duplicatePost, fixAndReschedule, retryPost } from "@/social/actions/posts";
import { useAction } from "@/social/components/app/use-action";

export function PostActions({ postId, status, canEdit, canDelete, canDuplicate, canFix }: { postId: string; status: string; canEdit: boolean; canDelete: boolean; canDuplicate: boolean; canFix: boolean }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const published = ["PUBLISHED", "PARTIALLY_PUBLISHED"].includes(status);

  return (
    <>
      {canEdit && <Button asChild variant="outline"><Link href={`/dashboard/social/compose?id=${postId}`}><Pencil /> Edit</Link></Button>}
      {canFix && ["FAILED", "PARTIALLY_PUBLISHED"].includes(status) && (
        <Button variant="outline" disabled={pending} onClick={() => run(() => fixAndReschedule(postId), { onSuccess: (d) => router.push(`/dashboard/social/compose?id=${d.id}`) })}>
          <Wrench /> Fix &amp; reschedule
        </Button>
      )}
      {canDuplicate && (
        <Button variant="outline" disabled={pending} onClick={() => run(() => duplicatePost(postId), { success: "Copy created as a draft.", onSuccess: (d) => router.push(`/dashboard/social/compose?id=${d.id}`) })}>
          <Copy /> Duplicate
        </Button>
      )}
      {canDelete && (
        <Button
          variant="outline"
          className="text-red-700 hover:text-red-800"
          disabled={pending}
          onClick={() => {
            const msg = published
              ? "Delete this post from the tool?\n\nIt will NOT be deleted from Facebook, Instagram, LinkedIn or X. It stays live there."
              : "Delete this post? This can't be undone.";
            if (confirm(msg)) run(() => deletePost(postId), { success: "Post deleted.", onSuccess: () => router.push("/dashboard/social/posts") });
          }}
        >
          <Trash2 /> Delete
        </Button>
      )}
    </>
  );
}

export function RetryButton({ postId, targetIds, label }: { postId: string; targetIds?: string[]; label: string }) {
  const router = useRouter();
  const { run, pending } = useAction();
  return (
    <Button size="sm" variant="outline" loading={pending} onClick={() => run(() => retryPost({ postId, targetIds }), { success: "Retrying now…", onSuccess: () => router.refresh() })}>
      <RotateCcw /> {label}
    </Button>
  );
}
