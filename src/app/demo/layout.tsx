import { DemoApp } from "@/components/demo-app";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <DemoApp>{children}</DemoApp>;
}
