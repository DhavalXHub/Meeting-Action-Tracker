import { connection } from "next/server";
import App from "@/components/App";

export default async function Page() {
  // Each response carries its own security nonce, so the page cannot be prerendered.
  await connection();
  return <App />;
}
