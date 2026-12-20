import type { Metadata } from "next";
import Link from "next/link";
import { Prose } from "@/components/legal/Prose";
import { ToolPage } from "@/components/tools/ToolPage";
import { LEGAL } from "@/lib/legal";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Terms of service", description: "The rules for using the service." };

export default function Page() {
  return (
    <ToolPage title="Terms of service" description={`Last updated: ${LEGAL.updated}`}>
      <Prose>
        <p>
          These terms are the agreement between you and {LEGAL.operator} (&quot;we&quot;, &quot;us&quot;) for your use of {SITE.name}. By using the service you accept
          them. If you don&apos;t accept them, please don&apos;t use it. Our <Link href="/privacy">Privacy policy</Link> explains how we handle personal data.
        </p>

        <h2>1. The service</h2>
        <p>
          {SITE.name} offers tools for working with PDFs, images and Office files, text recognition (OCR), and AI-assisted document tools. It is a{" "}
          <strong>preview</strong>: features, limits and availability can change, and parts may be unavailable or contain faults. It is currently free. If we introduce
          paid plans we will tell you first, and you will not be charged without agreeing.
        </p>

        <h2>2. Using it, and your account</h2>
        <ul>
          <li>You must be at least 13, and old enough to agree to these terms where you live.</li>
          <li>Many tools work without an account. The AI tools that send text to an outside service need one, and an email address you have confirmed.</li>
          <li>Keep your password safe and tell us if you think someone else has used your account. You are responsible for activity under your account.</li>
          <li>
            We cannot recover a lost account password if email isn&apos;t available, and nobody can recover a forgotten password on a PDF you protected. Keep your own
            copies.
          </li>
        </ul>

        <h2>3. Acceptable use</h2>
        <p>You agree not to:</p>
        <ul>
          <li>upload or process anything unlawful, or anything you have no right to use;</li>
          <li>use the service to harm, harass, defraud or infringe the rights of others, or to create or spread malware;</li>
          <li>try to break, probe, overload or bypass the limits and protections of the service, or access other people&apos;s data;</li>
          <li>use automated means to make requests beyond ordinary personal use, or resell the service, without our written permission;</li>
          <li>try to guess passwords with the Unlock tool on files that aren&apos;t yours.</li>
        </ul>
        <p>We may limit, suspend or end access, and delete an account, if you break these terms or put the service at risk.</p>

        <h2>4. Your files and content</h2>
        <ul>
          <li>You keep all rights in your files. You give us permission to process them, only as needed to run the tool you chose, and to send text to Google if you choose an AI tool.</li>
          <li>You confirm you have the right to upload what you upload, including the right to have it processed by us and, for AI tools, by Google.</li>
          <li>Files are deleted automatically after about 60 minutes. Keep your own copies. We are not a storage service and can&apos;t recover deleted files.</li>
        </ul>

        <h2>5. AI tools and results</h2>
        <ul>
          <li>AI and automated results can be wrong, incomplete or misleading. Summaries, answers, extracted fields and translations are aids, not authoritative records.</li>
          <li>
            Check important results against the original document before you rely on them. Do not rely on them for legal, medical, financial or other professional
            decisions. <strong>Contract analysis is not legal advice.</strong>
          </li>
          <li>Conversions to Word, Excel and PowerPoint are drafts. Layout, fonts and tables may differ from the original.</li>
          <li>Each AI request counts toward a daily allowance, and we may change allowances.</li>
        </ul>

        <h2>6. Redaction and security features</h2>
        <p>
          The redaction tool is built to remove what you cover from the new file, and the service checks its own output, but you must open the saved file and check it
          yourself before you share it. Your original upload and earlier copies still contain the text. Scans, pictures of text and some layouts may not be found by
          search-based redaction. You are responsible for deciding what to redact and for checking the result. Password protection is only as strong as the password you
          choose.
        </p>

        <h2>7. Availability and changes</h2>
        <p>
          We aim to keep the service running but don&apos;t promise it will always be available or error-free. We may change, limit or stop any part of it, including
          these terms. If we change the terms in a way that matters, we will tell you in the service or by email, and continuing to use it afterwards means you accept the
          new terms.
        </p>

        <h2>8. Our rights</h2>
        <p>
          The service, its design and its code belong to us or our licensors. These terms give you no rights in them beyond using the service as intended. If you send
          feedback, we may use it without owing you anything.
        </p>

        <h2>9. Liability</h2>
        <p>
          Nothing in these terms limits or excludes liability that cannot lawfully be limited or excluded, including liability for death or personal injury caused by
          negligence, for fraud or fraudulent misrepresentation, or your statutory rights as a consumer.
        </p>
        <p>
          Subject to that, the service is provided &quot;as is&quot; and &quot;as available&quot;. We are not liable for loss of data or files (including files
          deleted automatically), loss of profit, business or opportunity, or for losses that were not a foreseeable result of our breach. Our total liability to you for
          anything connected with the service is limited to £[amount, e.g. 100] or, if you have paid us, the amount you paid in the previous 12 months, whichever is
          greater. [Have a solicitor confirm this section, and how it applies to consumers and to businesses.]
        </p>

        <h2>10. Ending your use</h2>
        <p>
          You can stop using the service, and delete your account on the account page, at any time. We may suspend or end access as described in section 3, or if we
          discontinue the service. Sections that by their nature should continue, such as liability and governing law, continue afterwards.
        </p>

        <h2>11. Governing law and disputes</h2>
        <p>
          These terms are governed by the law of England and Wales, and the courts of England and Wales have jurisdiction, but if you are a consumer living elsewhere in
          the UK you keep any right to bring proceedings in your home courts. [Confirm with a solicitor.]
        </p>

        <h2>12. Contact</h2>
        <p>
          {LEGAL.operator}, {LEGAL.address}. Email: {LEGAL.email}.
        </p>
      </Prose>
    </ToolPage>
  );
}