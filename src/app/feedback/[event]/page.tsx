import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getEvent } from "@/lib/feedback";
import { isEventOpen } from "@/lib/feedbackServer";
import { FeedbackForm } from "@/components/feedback/FeedbackForm";

export const dynamic = "force-dynamic";

export function generateMetadata({ params }: { params: { event: string } }): Metadata {
  const ev = getEvent(params.event);
  if (!ev) return {};
  return { title: ev.title, description: ev.subtitle, manifest: null, robots: { index: false }, openGraph: { title: ev.title, description: ev.subtitle, type: "website" } };
}

// Public evaluation form, opened from the QR code at the event.
export default async function FeedbackPage({ params }: { params: { event: string } }) {
  const ev = getEvent(params.event);
  if (!ev) notFound();
  return <FeedbackForm event={ev} open={await isEventOpen(ev.key)} />;
}
