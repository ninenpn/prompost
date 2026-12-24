import type { Metadata, Viewport } from "next";

export const metadata: Metadata = { title: "แบบประเมินกิจกรรม", manifest: null, robots: { index: false } };

export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1 };

export default function FeedbackLayout({ children }: { children: React.ReactNode }) {
  return <div className="fixed inset-0 overflow-y-auto bg-gray-50 text-gray-900">{children}</div>;
}
