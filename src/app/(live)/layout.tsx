import { LiveApp } from "@/components/live-app";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <LiveApp>{children}</LiveApp>;
}
