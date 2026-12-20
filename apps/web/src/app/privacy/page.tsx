import type { Metadata } from "next";
import { Prose } from "@/components/legal/Prose";
import { ToolPage } from "@/components/tools/ToolPage";
import { LEGAL } from "@/lib/legal";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy policy", description: "What we collect, why, who sees it and how long we keep it." };

export default function Page() {
  return (
    <ToolPage title="Privacy policy" description={`Last updated: ${LEGAL.updated}`}>
      <Prose>
        <p>
          This policy explains how {SITE.name} handles personal data. It is written in plain language on purpose. If something here is unclear, ask us at{" "}
          {LEGAL.email}.
        </p>

        <h2>1. Who we are</h2>
        <p>
          {SITE.name} is operated by {LEGAL.operator} of {LEGAL.address} (&quot;we&quot;, &quot;us&quot;). We are the controller of the personal data described here.
          {LEGAL.icoNumber ? ` ICO registration: ${LEGAL.icoNumber}.` : ""}
        </p>

        <h2>2. What we collect</h2>
        <ul>
          <li>
            <strong>If you create an account:</strong> your email address, a hash of your password (never the password itself), whether you have confirmed your email,
            and the dates and counts of AI requests you make, which we use to apply your daily allowance.
          </li>
          <li>
            <strong>Sessions:</strong> when you sign in we store a hash of a random session token, and give your browser one cookie containing the token itself.
          </li>
          <li>
            <strong>Your IP address:</strong> we use it to limit abuse. Sign-in, registration and password-reset attempts are recorded against your IP address and
            email address for up to about two days. Our servers may also keep ordinary technical logs that include IP addresses.
          </li>
          <li>
            <strong>Files you upload</strong> to our tools, and the results we produce from them. See section 3.
          </li>
          <li>
            <strong>Document text you choose to send to an AI tool.</strong> See section 4.
          </li>
          <li>
            <strong>Messages you send us</strong>, if you email us.
          </li>
        </ul>
        <p>We do not run advertising or analytics trackers, and we do not sell personal data.</p>

        <h2>3. Your files</h2>
        <ul>
          <li>Files are processed on our server to do what you asked. We do not read them, and we do not use them to train any model.</li>
          <li>
            Uploaded files and the results are stored temporarily and deleted automatically after about 60 minutes. A clean-up runs every few minutes, so deletion can
            take slightly longer. Files are not copied into your account, and we cannot recover them afterwards.
          </li>
          <li>Many tools work without an account. Files you upload while signed out are handled the same way.</li>
          <li>Only the file you edit or convert is changed. Redaction and password protection apply to the new file, not to your original or to any earlier copy.</li>
        </ul>

        <h2>4. AI tools and Google</h2>
        <p>
          Some tools (summaries, chat, invoice and contract extraction, translation) send the <strong>text</strong> of your document, not the file itself, to Google&apos;s
          Gemini service so that it can write the answer. This only happens when you tick the box agreeing to it, after the page tells you what is sent. Chat sends the
          document text again with each question.
        </p>
        <ul>
          <li>Google handles that text under its own terms and privacy notices, which can differ for free and paid use of its API. Please read them before agreeing.</li>
          <li>
            If a document contains personal or confidential details you don&apos;t want shared, redact them first with the redaction tool, or don&apos;t use the AI tools
            on it.
          </li>
          <li>AI output can be wrong. Please see our Terms.</li>
          <li>Other tools, such as Key dates and amounts, Compare PDFs and Extract tables, run on our server and send nothing to Google.</li>
        </ul>

        <h2>5. Email</h2>
        <p>
          We use Brevo to send account emails (confirming your address and resetting your password). Brevo receives your email address and the content of those emails.
          We do not send marketing email.
        </p>

        <h2>6. Cookies and similar storage</h2>
        <ul>
          <li>
            We set one cookie, <code>docora_session</code>, to keep you signed in. It is strictly necessary for the service you asked for, is marked HttpOnly, and
            lasts up to 30 days or until you sign out.
          </li>
          <li>Your browser may also store small settings for the site, such as your light or dark theme choice. These stay on your device.</li>
          <li>We don&apos;t use advertising or analytics cookies. If that changes we will ask for your consent first and update this page.</li>
        </ul>

        <h2>7. Why we use your data (legal bases)</h2>
        <ul>
          <li>
            <strong>To provide the service you asked for</strong> (contract): running your account, processing your files, sending account emails.
          </li>
          <li>
            <strong>To keep the service safe and working</strong> (legitimate interests): rate limits, abuse prevention, fixing faults.
          </li>
          <li>
            <strong>To send document text to Google</strong> (your consent), which you can decline by not using those tools.
          </li>
          <li>
            <strong>To meet legal obligations</strong>, where they apply.
          </li>
        </ul>

        <h2>8. How long we keep things</h2>
        <ul>
          <li>Uploaded files and results: about 60 minutes.</li>
          <li>Account details: until you delete your account.</li>
          <li>Sessions: until they expire (up to 30 days) or you sign out. Changing your password signs out every device.</li>
          <li>AI usage records and sign-in attempt records: a short rolling period (about two days), then removed. Account usage counts disappear with your account.</li>
          <li>Server logs: [state how long you keep them, e.g. 30 days].</li>
          <li>Emails you send us: [state how long, e.g. as long as needed to deal with your request].</li>
        </ul>
        <p>You can delete your account yourself on the account page. That removes your email, password hash, sessions and usage record. We hold no documents to remove.</p>

        <h2>9. Who we share data with</h2>
        <ul>
          <li>
            <strong>Google</strong>, for AI requests you agree to (section 4).
          </li>
          <li>
            <strong>Brevo</strong>, to send account emails (section 5).
          </li>
          <li>
            <strong>{LEGAL.hosting}</strong>, which hosts the service.
          </li>
          <li>Professional advisers, or authorities where the law requires it.</li>
        </ul>
        <p>We do not sell personal data.</p>

        <h2>10. Transfers outside the UK</h2>
        <p>
          Some of the services above may process data outside the UK. Where they do, we rely on the safeguards that UK law allows, such as the UK&apos;s approved
          transfer terms or an adequacy decision. [Confirm the safeguards for each provider before launch.]
        </p>

        <h2>11. Your rights</h2>
        <p>
          Under UK data protection law you can ask us for access to your data, correction, deletion, restriction, a portable copy, and you can object to processing based
          on legitimate interests. Where processing is based on consent you can withdraw it at any time. Email {LEGAL.email}. We will usually reply within one month.
        </p>
        <p>
          If you are unhappy with how we handle your data, you can complain to the Information Commissioner&apos;s Office at{" "}
          <a href="https://ico.org.uk" rel="noreferrer">
            ico.org.uk
          </a>
          . We would appreciate the chance to put things right first.
        </p>

        <h2>12. Security</h2>
        <p>
          Passwords are hashed, session tokens are stored only as hashes, and password-protected PDFs use AES-256 encryption. No system is perfectly secure, and we can
          not guarantee it. Please use a strong, unique password. A forgotten PDF password cannot be recovered by anyone.
        </p>

        <h2>13. Children</h2>
        <p>The service is not directed at children under 13, and we do not knowingly collect their data. If you think a child has given us data, contact us and we will delete it.</p>

        <h2>14. Changes</h2>
        <p>We may update this policy. We will change the date at the top, and for significant changes we will tell you in the service or by email.</p>

        <h2>15. Contact</h2>
        <p>
          {LEGAL.operator}, {LEGAL.address}. Email: {LEGAL.email}.
        </p>
      </Prose>
    </ToolPage>
  );
}