import Image from "next/image";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import motif16 from "@/public/motif-16.svg";
import CampaignWizard from "./CampaignWizard";
import { Toaster } from "sonner";

export const metadata = {
  title: "Start a Campaign | Village Boost",
  description:
    "Set up your Village Boost campaign: the basics, your story, funding goal and rewards.",
};

export default async function StartCampaignPage() {
  // proxy.ts already redirects logged-out visitors; this is the second check
  // the Next.js auth guide recommends, close to the page itself.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/start-campaign");

  return (
    <main className="relative overflow-x-clip bg-paper pt-32 pb-20 lg:pt-40 lg:px-30 md:px-8 px-4">
      <div className="mx-auto max-w-7xl">
        {/* Hero */}
        <div className="relative">
          <Image
            src={motif16}
            alt=""
            className="w-20 md:w-40 lg:absolute lg:left-0 lg:-top-8"
            priority
          />
          <h2 className="mt-6 text-center lg:mt-0 lg:pt-14">
            Start Your Campaign
          </h2>
        </div>

        <CampaignWizard />
      </div>
      {/* Pop-up messages, e.g. when submitting fails. Same setup as the auth pages. */}
      <Toaster
        position="top-right"
        richColors
        toastOptions={{ style: { fontFamily: "var(--font-manrope)" } }}
      />
    </main>
  );
}
