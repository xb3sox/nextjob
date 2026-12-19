# Application Tracking User Guide

Track all your job applications, inspect cryptographic submission receipts, and manage application outcomes.

## 1. Application Tracker UI & Views

The Application Tracker organizes your active job search into clear status views:

- **Planned:** Jobs saved or staged for future application.
- **Needs Approval:** Applications awaiting your review on high-risk or sensitive field approvals.
- **Applying:** Applications currently in progress or executing through an ATS connector.
- **Applied:** Applications submitted and pending recruiter feedback.
- **Interview:** Applications progressed to screening or interview rounds.
- **Offer / Rejected / Withdrawn:** Final application outcome states.

Use the search bar and filter controls to narrow applications by company name, job title, status, or date range.

### Pipeline analytics

The submitted stage counts each application once using its receipt, recorded submission date or submission history. It includes submissions you report without an employer confirmation. A failure or withdrawal before sending does not count. A later failure, withdrawal or rejection keeps a recorded submission in the funnel.

“No reply recorded after 14 days” divides the number of applications without a recorded acknowledgement or reply by all recorded submissions sent at least 14 full days ago. A late reply updates this figure when recorded. Younger submissions without a recorded reply appear separately. Submissions without a usable send date remain in the funnel and are excluded from the rate.

Acknowledgements and substantive replies count applications, so repeated events do not increase the totals. Recorded interviews and rejections also count toward substantive replies. The average uses the first dated substantive reply after submission for each application. A corrected reply uses the latest recorded details and its actual occurrence date. Unmatched deliveries have no effect until linked to an application.

## 2. Submission Receipts

NextJob generates an immutable submission receipt for every completed application:

- **Cryptographic Hashes:** The receipt stores SHA-256 hashes of submitted fields and answers, preserving proof of submission without storing unencrypted sensitive values in receipt logs.
- **Job Version & Provenance:** Stores the exact job snapshot version, connector ID, timestamp, and confirmation evidence.
- **Verification Status:** Receipts carry a verification status (`unverified` vs. `verified`).
- **Integrity Validation:** Receipts are content-hashed. Any manual alteration invalidates the receipt check.

## 3. Manual Outcome Updates

Keep your tracker accurate by recording updates:

- **Update Status:** Change an application's state to _Interview_, _Offer_, _Rejected_, _Withdrawn_, or _Hired_.
- **Add Notes:** Record interview dates, recruiter contacts, or feedback notes.
- **Withdrawal:** Mark applications as withdrawn if you accept another offer or choose to opt out.

## Employer responses

Open **Applications** and select the exact role. Under **Employer responses**, choose **Add response**, choose the message type, enter its source and time, and save. A deadline is optional. Enter the received time in your local time. For a deadline, enter the time the employer gave, then select their time zone. It defaults to yours. If the clock repeats that minute, choose the UTC offset shown by the employer. Use **Correct entry** to fix a message you entered. Keep distinct interview rounds as separate entries. Submission receipts and their verification evidence stay available on the same role.

An automated acknowledgement records delivery. A substantive reply, interview invitation or confirmed rejection records the employer’s response. An overdue date alone leaves the response unknown. **Today** links an invitation or due reminder to that application.

Use **Personal reminder** on any role. If the owner has recorded an employer commitment for an eligible pilot role, you can opt in to display its agreed date and source. Clear the checkbox to hide it. Sharing a CV or arranging an introduction follows the owner-led pilot process.

An employer message awaiting your choice appears separately from recorded responses. Check the source, role and reference before choosing **Link to** on the correct application. If identity cannot be verified, use **Add response** on the role you recognize. You can enter responses without connecting a mailbox.

## Offers

Move a role to **Offer** when you receive one. The **Offer** section on that role answers three questions: does it work for you, what is missing and when must you decide.

- **Edit offer terms** records the source, currency, base pay and pay period, benefits, location, work arrangement, decision deadline with its time zone, and your priorities. Leave a field empty when you don't know it; it shows as _Unknown_ and is never guessed. Enter the currency as its three-letter code, such as USD, SAR or EUR.
- **Deadline passed** appears when the deadline is over and you haven't recorded a decision.
- **Compare with another offer** puts base pay on an annual basis (12 months, 52 weeks, 260 working days or 2,080 working hours). Offers in different currencies are named side by side and are not converted. An offer without currency, amount or pay period can't be compared yet.
- **Clarification or negotiation draft** keeps a question or counter-offer you write. NextJob doesn't send it; copy it into your own email.
- **Your decision** records **Accept**, **Decline** or **Withdraw**. Select it again to clear it. The role stays at **Offer**: receiving an offer is recorded separately from your decision, and a declined offer still counts as received in your analytics.
- After you accept, NextJob offers to pause reminders on your other applications. Nothing is paused until you choose **Pause other reminders**. Paused reminders stay hidden from Today, the reminders list and the digest, but their dates are kept. Choose **Resume other reminders**, or change or clear your decision, to bring them back.
