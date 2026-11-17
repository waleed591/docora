import { Hero } from "@/components/sections/Hero";
import { PopularTools } from "@/components/sections/PopularTools";
import { ToolCategories } from "@/components/sections/ToolCategories";
import { AiAssistant } from "@/components/sections/AiAssistant";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { Security } from "@/components/sections/Security";
import { Pricing } from "@/components/sections/Pricing";
import { Faq } from "@/components/sections/Faq";

export default function HomePage() {
  return (
    <>
      <Hero />
      <PopularTools />
      <ToolCategories />
      <AiAssistant />
      <HowItWorks />
      <Security />
      <Pricing />
      <Faq />
    </>
  );
}