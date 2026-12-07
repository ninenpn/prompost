import { notFound, redirect } from "next/navigation";
import { RESERVED_SLUGS } from "@/lib/slug";

// The client link opens on โปรไฟล์: every clip with its status.
export default function ClientSlugPage({ params }: { params: { slug: string } }) {
  if (RESERVED_SLUGS.has(params.slug)) notFound();
  redirect(`/${params.slug}/files`);
}
