"use client";
import { useState } from "react";

// One question per screen, tap to answer and move on. Answers plus promo
// consent save to the users record; skipping saves nothing.
const STEPS = [
  {
    key: "useCase",
    title: "What will you use Anyway for?",
    options: [
      ["family-friends", "Send to family and friends"],
      ["receive-payments", "Receive payments"],
      ["business-payroll", "Business or payroll"],
      ["developer-api", "Build with the API"],
      ["just-testing", "Just testing it"],
    ],
  },
  {
    key: "frequency",
    title: "How often do you send money?",
    options: [
      ["weekly", "Every week"],
      ["monthly", "Every month"],
      ["sometimes", "Sometimes"],
      ["first-time", "This is my first time"],
    ],
  },
  {
    key: "receiverRegion",
    title: "Where are the people you pay?",
    options: [
      ["nigeria", "Nigeria"],
      ["africa", "Elsewhere in Africa"],
      ["outside-africa", "Outside Africa"],
      ["everywhere", "Everywhere"],
    ],
  },
] as const;

export function OnboardingSurvey({ email, publicKey, onDone }: {
  email: string;
  publicKey: string;
  onDone: () => void;
}) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [promo, setPromo] = useState(false);
  const [mail, setMail] = useState(email || "");
  const [saving, setSaving] = useState(false);

  async function finish(nextAnswers: Record<string, string>, consent: boolean) {
    setSaving(true);
    try {
      if (mail.includes("@")) {
        await fetch("/api/users", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: mail, publicKey, consentPromo: consent, consentSource: "onboarding-survey", survey: nextAnswers }),
        });
      }
    } catch {}
    localStorage.removeItem("anyway-onboarding-pending");
    localStorage.setItem("anyway-onboarding-done", "1");
    onDone();
  }

  const current = STEPS[step];
  return (
    <div className="approval-scrim" role="dialog" aria-modal="true" aria-label="Quick questions">
      <section className="approval-sheet onboarding-sheet">
        <div className="onboarding-progress" aria-hidden="true">
          {[...STEPS, null].map((_, index) => (
            <span key={index} className={index <= step ? "on" : ""} />
          ))}
        </div>
        {current ? (
          <>
            <h2>{current.title}</h2>
            <p className="approval-detail">Step {step + 1} of {STEPS.length + 1}. Tap one answer.</p>
            <div className="onboarding-options">
              {current.options.map(([value, label]) => (
                <button key={value} type="button" className="btn-ghost" onClick={() => {
                  setAnswers({ ...answers, [current.key]: value });
                  setStep(step + 1);
                }}>{label}</button>
              ))}
            </div>
            <button type="button" className="btn-ghost" onClick={() => { localStorage.removeItem("anyway-onboarding-pending"); localStorage.setItem("anyway-onboarding-done", "1"); onDone(); }}>Skip for now</button>
          </>
        ) : (
          <>
            <h2>Stay in the loop?</h2>
            <p className="approval-detail">Product updates and offers by email. Optional, and only if you tick the box.</p>
            {!email && (
              <input className="input" type="email" value={mail} onChange={(e) => setMail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
            )}
            <label className="consent-row">
              <input type="checkbox" checked={promo} onChange={(e) => setPromo(e.target.checked)} />
              <span>Email me Anyway product updates and offers.</span>
            </label>
            <div className="row">
              <button type="button" className="btn-ghost" disabled={saving} onClick={() => finish(answers, false)}>Not now</button>
              <button type="button" className="btn" disabled={saving} onClick={() => finish(answers, promo)}>{saving ? "Saving..." : "Done"}</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
