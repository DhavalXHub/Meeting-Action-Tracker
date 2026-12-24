import { LiveApp } from "@/components/live-app";
import { audioReady } from "@/lib/transcribe";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <LiveApp audio={audioReady()}>{children}</LiveApp>;
}
