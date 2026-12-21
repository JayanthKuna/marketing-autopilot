import { redirect } from "next/navigation";

// The site root sends people to the Reviewer guide, the first stop after login.
export default function Home() {
  redirect("/reviewer");
}
