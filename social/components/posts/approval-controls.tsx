"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { Button } from "@/social/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/social/components/ui/card";
import { Field, Input, Select, Textarea } from "@/social/components/ui/input";
import { approvePost, rejectPost } from "@/social/actions/posts";
import { useAction } from "@/social/components/app/use-action";

// Approve (choosing when it goes out) or reject (comment required).
export function ApprovalControls({ postId, hasProposedTime, tz, tzLabel, compact }: { postId: string; hasProposedTime: boolean; tz: string; tzLabel: string; compact?: boolean }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [mode, setMode] = useState<"proposed" | "now" | "queue" | "at">(hasProposedTime ? "proposed" : "at");
  const [local, setLocal] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [comment, setComment] = useState("");
  const done = () => router.refresh();

  const body = (
    <div className="space-y-3">
      {!rejecting ? (
        <>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="When should it go out?" htmlFor={`mode-${postId}`}>
              <Select id={`mode-${postId}`} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className="w-56">
                {hasProposedTime && <option value="proposed">At the proposed time</option>}
                <option value="at">At a time I choose</option>
                <option value="queue">Next free queue slot</option>
                <option value="now">Publish now</option>
              </Select>
            </Field>
            {mode === "at" && (
              <Field label={`Time (${tz}, ${tzLabel})`} htmlFor={`at-${postId}`}>
                <Input id={`at-${postId}`} type="datetime-local" value={local} onChange={(e) => setLocal(e.target.value)} className="w-56" />
              </Field>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button loading={pending} onClick={() => run(() => approvePost({ postId, mode, local: local || null }), { success: "Approved.", onSuccess: done })}>
              <Check /> Approve
            </Button>
            <Button variant="outline" onClick={() => setRejecting(true)} disabled={pending}><X /> Reject</Button>
          </div>
        </>
      ) : (
        <>
          <Field label="What needs to change? (the author will see this)" htmlFor={`rej-${postId}`}>
            <Textarea id={`rej-${postId}`} value={comment} onChange={(e) => setComment(e.target.value)} required />
          </Field>
          <div className="flex gap-2">
            <Button variant="destructive" loading={pending} disabled={comment.trim().length < 3} onClick={() => run(() => rejectPost({ postId, comment }), { success: "Rejected. The author has been notified.", onSuccess: done })}>
              Reject post
            </Button>
            <Button variant="ghost" onClick={() => setRejecting(false)}>Cancel</Button>
          </div>
        </>
      )}
    </div>
  );
  if (compact) return body;
  return (
    <Card className="border-amber-300">
      <CardHeader><CardTitle>Waiting for your approval</CardTitle></CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}
