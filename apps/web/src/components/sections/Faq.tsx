import Link from "next/link";
import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";

const FAQS: Array<{ q: string; a: ReactNode }> = [
  {
    q: "Which tools work right now?",
    a: "This is a preview, and the tools listed on the site work today: PDF tools (merge, split, compress, rotate, organise, edit, redact, flatten, repair, watermark, page numbers, passwords and metadata), conversions between PDF, images, Word, Excel and PowerPoint, OCR, image tools, and AI tools for summaries, questions, invoice and contract details, translation and comparing documents. Results are drafts, and quality varies by document, so always check the output.",
  },
  {
    q: "What happens when I drop a file on the homepage?",
    a: "The file is checked in your browser and you're shown the tools that fit it. Nothing is uploaded until you open a tool, and nothing is processed until you press that tool's action button.",
  },
  {
    q: "How are my documents handled?",
    a: (
      <>
        Files you use with our tools are processed on our server, are not read by us and are not used to train any model. Uploads and results are deleted automatically
        after about 60 minutes, and we can&apos;t recover them afterwards, so keep your own copies. Read the full <Link href="/privacy" className="font-medium text-accent-text underline">Privacy policy</Link>.
      </>
    ),
  },
  {
    q: "Does the AI send my document to anyone?",
    a: "Only the AI tools do, and only after you tick a box agreeing to it. They send the text of the document (not the file) to Google's Gemini service, and the page tells you exactly what is sent first. These tools need a free account with a confirmed email. Other tools, such as Key dates and amounts, Compare PDFs and Extract tables, run on our server and send nothing anywhere. If a document holds details you don't want shared, redact them first or don't use the AI tools on it.",
  },
  {
    q: "Can I trust the AI results?",
    a: "Treat them as aids, not authoritative records. AI summaries, answers, extracted fields and translations can be wrong or incomplete, and conversions to Word, Excel and PowerPoint are drafts. Answers cite their pages so you can check them. Contract analysis is not legal advice, and none of this should be relied on for legal, medical or financial decisions without checking the original.",
  },
  {
    q: "Is it free? Are there limits?",
    a: "Yes, it's free during the preview and payments are switched off. File tools work without an account, with limits of 25 MB per file and 500 pages per PDF (fewer for some tools). AI tools need a free account and allow 20 requests per 24 hours, and 5 per minute. Limits can change. Paid plans may come later, and you won't be charged without agreeing.",
  },
  {
    q: "What if I forget my password?",
    a: "Use \"Forgot your password?\" on the sign-in form and we'll email you a link that works once and lasts an hour. You can delete your account any time from the account page. That removes your email, password hash and usage record. A forgotten password on a PDF you protected can't be recovered by anyone.",
  },
  {
    q: "Is redaction really permanent?",
    a: "In the saved file, yes: redacted pages are rebuilt as pictures, and the service checks that no text is left on them. But your original upload and any earlier copies still contain the text, and search-based redaction can't find text inside scans. Always open the saved file and check it before you share it.",
  },
  {
    q: "Can you unlock any PDF?",
    a: "No. The Unlock tool removes a password that you provide, for a document you're allowed to open. It doesn't guess or crack passwords.",
  },
];

export function Faq() {
  return (
    <section id="faq" className="py-20 sm:py-24">
      <Container className="max-w-3xl">
        <SectionHeading eyebrow="FAQ" title="Questions, answered" />
        <div className="mt-10 space-y-3">
          {FAQS.map((item) => (
            <details key={item.q} className="group rounded-2xl border border-border bg-surface shadow-card">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 font-medium [&::-webkit-details-marker]:hidden">
                {item.q}
                <ChevronDown className="h-5 w-5 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180" aria-hidden />
              </summary>
              <div className="px-5 pb-5 leading-relaxed text-muted">{typeof item.a === "string" ? <p>{item.a}</p> : item.a}</div>
            </details>
          ))}
        </div>
      </Container>
    </section>
  );
}