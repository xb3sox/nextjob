# Product Context: NextJob

## Register

product

## Positioning

**Find jobs you want, show why you fit, and know what to do next through the offer.**

The product goal is interviews for roles the candidate wants and offers they can evaluate. The [delivery plan](tasks/plan.md) names the work still to ship. The four steps below describe the existing application workflow.

NextJob runs a job search as four steps, **Find → Prep → Apply → Track**:

1. **Find**: roles from public job boards, scored for fit with the reasons and the deal-breakers.
2. **Prep**: NextJob drafts a tailored CV and cover letter only from facts the candidate verified; it invents nothing. The candidate can edit the wording before approving, and what they approve is what gets recorded. (When the extension fills an employer form, it uses the candidate's profile details and the answers they approved for reuse.)
3. **Apply**: the candidate approves the prepared documents (CV summary, tailored statements, cover letter); the approval is bound to their SHA-256 hash, and a submission is only recorded against that approved version. NextJob opens the job's application page when it has a safe link to it (otherwise the application waits as **Ready** and the candidate opens it themselves); where supported, the extension fills the form. **The candidate submits it.** It is then recorded one of two ways: after a successful fill pass on a supported form (even one whose fields were already filled), the extension sees the candidate's submit and records it when the page matches exactly one approved application waiting to be submitted (**Submission Uncertain**), or the candidate records it with **Confirm Submitted**, which is **Confirmed** at once if they paste the employer's confirmation code or message and **Submission Uncertain** if not. Evidence added later turns an uncertain record into **Confirmed**. Every recorded submission has a receipt.
4. **Track**: replies, interviews and outcomes in one list, each with its next step.

## Product Purpose

One career profile of verified facts drives every application. NextJob checks hard eligibility (work authorization, sponsorship, location) before ranking, tailors documents without fabrication, and tracks each application through its lifecycle with a verifiable submission receipt.

## Target Users

NextJob serves job seekers across the GCC and worldwide, including people applying locally, across borders or for remote roles. Candidates choose their target markets independently of their nationality, current location or interface language.

- **Primary:** job seekers, especially software engineers and knowledge workers, who apply to many roles and want each application to be accurate without retyping the same facts.
- **Secondary:** candidates in cross-border or remote searches who need work-authorization and sponsorship checked before they spend time applying.

## Brand Personality & Voice

- **Tone:** calm, clear, practical.
- **Voice:** plain language, short sentences, honest. Say what happens and what the person needs to do. No hype, no "AI-powered" filler, no promises NextJob cannot keep (it does not guarantee interviews or offers).
- **Visual feel:** Pipeline neutrals, Geist and one indigo action. The successor shell in [DESIGN.md](DESIGN.md) is being tested for findability in #565.

## Anti-References

- **Teal / Jobscan:** dashboards full of decorative charts and progress rings, keyword stuffing behind paywalls.
- **Unreviewed bulk submissions:** keep candidate control and a record of the documents approved for each application.
- **Generic AI SaaS templates:** neon and purple gradients, gradient text, glassmorphism, floating cards, meaningless animation, placeholder testimonials.

## Strategic Design Principles

1. **One next action:** show the action that advances this candidate’s search. Put workflow steps on the relevant role. Prioritize an upcoming interview or expiring offer.
2. **Actions over analytics:** show what needs the person now; history and charts come after, or on demand.
3. **Only true facts:** NextJob never generates skills, dates, employers or credentials the candidate has not verified; any edits the candidate makes are theirs and are shown before approval.
4. **Your OK on each one:** NextJob records a submission only against documents the candidate approved (bound to their hash); any change to them needs a new approval. The candidate submits each form themselves and stays in control of what goes to the employer.
5. **Progressive disclosure:** keep views simple; evidence, hashes and full questionnaires open on demand.
6. **Bilingual parity:** English and Arabic (RTL) are equal citizens, with logical layout properties and mirrored icons.

## Outcome measures

Measure candidates receiving an invitation for a previously wanted role within 30 days and candidates receiving a genuine offer within 90 days. Capture results across channels and distinguish self-report from employer evidence. The [measurement issue](https://github.com/xb3sox/nextjob/issues/570) defines the comparison. Employer participation is an [opt-in pilot](https://github.com/xb3sox/nextjob/issues/571).
