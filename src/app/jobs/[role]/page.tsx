import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ROLE_TITLE, isJobRole } from "@/lib/jobs";
import { loadOpenings } from "@/lib/jobsServer";
import { JobApplyForm } from "@/components/jobs/JobApplyForm";

export const dynamic = "force-dynamic";

export function generateMetadata({ params }: { params: { role: string } }): Metadata {
  if (!isJobRole(params.role)) return {};
  const title = `สมัครงาน ${ROLE_TITLE[params.role]}`;
  return { title, description: "กรอกใบสมัครออนไลน์ ใช้เวลาประมาณ 10–15 นาที", manifest: null, robots: { index: false }, openGraph: { title, type: "website" } };
}

// Public application form. The role comes from the link, so nobody has to pick it.
export default async function JobRolePage({ params }: { params: { role: string } }) {
  if (!isJobRole(params.role)) notFound();
  const openings = await loadOpenings();
  const o = openings[params.role];
  return <JobApplyForm role={params.role} open={o.isOpen} intro={o.intro} />;
}
