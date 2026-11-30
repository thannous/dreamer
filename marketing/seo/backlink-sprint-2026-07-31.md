# Noctalia authority sprint — 2026-07-31

## Operating boundary

This file is the execution source of truth for the current backlink sprint. Research, local content, copy and QA can proceed autonomously. Account creation, form submission, email or DM sending, publication, paid placement, reciprocal links and Ahrefs report-credit consumption require explicit approval.

The A/B/C execution batch was approved on 2026-07-31. No spending, invented identity, CAPTCHA solving or unverified publication claim is implied by that approval. The user then explicitly authorized pushing the SEO commits to `master`, including the resulting Cloudflare Production deployment. The push and production verification completed on 2026-07-31.

The user added a geopolitical trust constraint on 2026-08-02: do not use Russian-operated platforms. Any operator with unresolved Russian ownership or operational ties is excluded by default; a Russian-language interface alone is not treated as evidence of Russian operation. No account, message or submission may proceed until the legal operator and current location are independently verified.

## Baseline captured today

Ahrefs project dashboard, read on 2026-07-31 without opening a detailed report or consuming a report credit:

| Metric | Current value | 30-day change | Interpretation |
| --- | ---: | ---: | --- |
| Domain Rating | 0 | — | Authority remains below Ahrefs' first displayed point. |
| Referring domains | 348 | +143 | Raw discovery volume is high but does not prove useful link equity. |
| Organic traffic estimate | 3.4K | +2.3K | Organic visibility is growing despite DR 0. |
| Organic keywords | 868 | +312 | Content breadth is growing; authority is the weak layer. |
| Google Search clicks | 4K over 28 days | Previous 3K milestone on 2026-07-17 | Search Console milestone dated 2026-07-29; this proves growing visibility, not stronger backlink authority. |
| Site Audit health | 100 | — | 1.6K pages crawled, 0 broken and 0 blocked in the 2026-07-27 crawl. |

The detailed referring-domain report was intentionally not opened. The expanded manual recovery pass verifies four independent domains with at least one indexable and followed listing page: PeerPush, JunkStartups, Launch Llama and SaaSHub. The large Ahrefs count must not be reported as 348 quality endorsements.

The 4K-click Search Console milestone was received at `thannous@gmail.com` in message `19fb7b8d5e1cd617`. It reports the 28-day threshold reached on 2026-07-29; it is retained as a dated milestone rather than a full Search Console export.

## Evidence update — 2026-08-02

Ahrefs Gmail message `19fbe540f2066626` reports, for 2026-07-01 through 2026-08-01, three new referring domains, four new backlinks and one lost backlink. This is an alert delta, not a current absolute DR or referring-domain total; those absolute metrics were not re-read and must not be inferred from the email.

The four alerted surfaces were independently checked before being counted:

| Surface | Current evidence | Treatment |
| --- | --- | --- |
| PeerPush | `https://peerpush.com/p/noctalia` is HTTP 200, self-canonical and `index, follow`; the direct Noctalia link has `rel="noopener"`. The old `.net` route now uses `.com` as canonical. Ahrefs reports DR 70. Its current Terms do not identify a legal entity, address or concrete operating jurisdiction. | Retain the already-live followed citation as technical evidence, but perform no new account, boost, payment, engagement or submission while the operator location and non-Russian status remain independently unverified. |
| StackScope | The rendered 3 July directory filters to a real Noctalia row and a public 9.1/10 launch report. StackScope identifies DATAFREAK LTD, company 17328826, and publishes current About, Privacy, Terms and contact routes. The launch page's outbound links use `rel="nofollow noopener"`. | Legitimate topical citation, but current DOM overrides Ahrefs' historical dofollow label; exclude from followed equity. |
| Droidspy | The public package profile is HTTP 200, indexable and self-canonical, with a direct Website link using `noopener noreferrer` and no `nofollow`. Terms, Privacy and Contact pages are live. | Count as followed, but only as a low-authority secondary citation: Ahrefs reports DR 0 and the public legal pages do not name an operator. |
| Dreammeaniings | The Spanish article currently returns HTTP 200 and links to Noctalia with `nofollow`; Ahrefs reports DR 7 and also marked the same URL lost after a crawl error. | Low-trust, unstable citation. Do not pursue, pay, reciprocate or count it as quality authority. |

The manual page totals therefore move from four to six verified indexable followed pages after the GSC reconciliation and from four to seven verified indexable nofollow pages after the later Mental Momentum discovery. This is a page-level audit, not proof that Ahrefs DR has increased.

## Search Console link inventory — 2026-08-03

The authenticated `sc-domain:noctalia.app` Links report currently exposes 149 external links from eight source domains to four Noctalia pages. The complete dated reconciliation is stored in [2026-08-03-external-links-baseline.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/search-console/2026-08-03-external-links-baseline.md).

The total is highly concentrated: 89 `google.com` source pages are only the base Google Play listing and localized `hl=` variants, 39 come from the nofollow Good AI Tools listing and 14 come from SaaSHub. Chrome-Stats contributes three rows; AppBrain, Crunchbase, Dreammeaniings and Tham Hiem Mekong contribute one each. The eight-domain GSC inventory and Ahrefs' current 360-domain project-card value measure different discovery corpora and must not be substituted for one another.

Tham Hiem Mekong is the only newly reconciled manual surface. Its exact Italian source page is Google-indexed, self-canonical and links to Noctalia with `rel="noopener noreferrer"` and no `nofollow`. The root domain publishes Vietnamese tax number `1801226459`, a Cần Thơ address and a tourism licence; current search results identify MEKONG DELTA EXPLORER AND EVENT CO., LTD, so the accountable non-Russian operator gate passes. The translated broad-topic Q&A page and its unrelated automotive author profile still fail the editorial-quality gate. It is retained as a sixth technically followed page with `followed_low_trust` treatment, with no outreach, payment, reciprocity or quality-authority claim.

## Ahrefs dashboard refresh — 2026-08-03

The authenticated project `9361004` dashboard was re-read without opening the detailed referring-domain report or consuming a report credit. Monthly-volume metrics now show DR `0`, 360 referring domains (`+130` over 30 days), estimated organic traffic `4.2K` (`+3K`) and 894 organic keywords (`+299`). Site Audit health remains 100. The raw referring-domain total increased from 348 on 2026-07-31, yet DR remains below Ahrefs' first displayed point. This strengthens the sprint's quality conclusion: more discovered domains alone are not the target; followed, relevant editorial citations from accountable publishers are.

## Editorial discovery and pending-state check — 2026-08-03

The third rendered discovery pass is recorded in [editorial-discovery-wave-3-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-3-2026-08-03.md). Seven new domains were added as exclusions or evidence-blocked prospects rather than padded into the outreach queue. TinkeringProd was the only new page with a strong topical article and direct followed competitor-domain links, but its author, legal operator and non-Russian location could not be established; no message was sent. Craftnote failed the editorial-quality gate, while Empath, Talkamore and Inner Journal did not link competing product domains. MakeUseOf's relevant 2021 article routes app references through affiliate Google Play links. Direct Wirecutter access was blocked by Chrome's site-safety policy and was not retried through another browser or raw request.

The pending-publication check found no indexed Noctalia result for AI Tools Inc, AllThingsAI or Uneed. Good AI Tools remains unchanged and `nofollow` after the factual correction. An exact `contact@noctalia.app` inbox search found no reply, bounce or acknowledgement from the six 2026-08-03 recipients. The 10:18 Chrome recheck of Uneed still shows an index, follow launch page with a 157-day countdown and no visible `noctalia.app` anchor; its 2027-01-08 scheduled launch remains queued, not live. Make Tech Easier remains the strongest qualified unsubmitted route: the current page still exposes its unpaid General Enquiries form, the earlier prefill did not persist, and the current Chrome session shows both the cookie-consent dialog and an empty Turnstile response. A user must clear those two gates before submission.

The fourth rendered discovery pass is recorded in [editorial-discovery-wave-4-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-4-2026-08-03.md). Murkaverse, Plume and mic.so publish current product-owned comparisons but give named competitors no outbound domain citations, so all three fail the authority-value gate before contact. MobileAppDaily publishes a current named-author guide and an India address, but almost every app link points to a mobile store and its product route explicitly sells advertising, custom rank and promotional reviews. It was rejected under the no-spend boundary without emailing the public editor address or using the form.

The fifth rendered discovery pass is recorded in [editorial-discovery-wave-5-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-5-2026-08-03.md). Journal Lock and Rojlekho publish current product-owned guides but do not cite competing developer domains. Blink's OpenClaw voice-journaling use case mentions Day One and Dayora without linking either product and exposes no named-author editorial route. All three fail the domain-citation gate before contact; no message, form, account or product data was used.

## First follow-up preparation — 2026-08-05

The exact replies and send gates are stored in `marketing/seo/backlink-follow-up-wave-1-2026-08-05.md`. The twelve route records that previously carried a 2026-08-05 date do not authorize twelve messages. Ten existing email threads are eligible only after a fresh no-reply, no-bounce, no-live-link check. App Charts has no reply thread and must not receive a duplicate contact-form submission. JournPad remains delivery-gated; its calendar dates are cleared until Gmail supplies authoritative delivery confirmation, after which a new three-day interval must be observed. Each eligible reply adds one new factual resource or test angle, stays in the original thread and asks for neither a link, ranking, placement date nor guaranteed inclusion.

The next conditional batch is prepared in `marketing/seo/backlink-follow-up-wave-2-2026-08-08.md`. It covers the ten currently dated 2026-08-08 routes, including the single consolidated KapanLagi source-reclamation route and the new Sleepopolis thread. The file is preparation only: every route still requires fresh reply, bounce, opt-out and live-link checks on the day, and no scheduled draft receives a follow-up date until its Sent-folder transmission is proven.

### Inbox and scheduled-send stop check — 2026-08-03 08:18 CEST

The authenticated `contact@noctalia.app` Zimbra session was checked in the real Chrome browser. Exact `in:inbox from:` searches returned zero messages for the fourteen tracked sender domains: AndroidAyuda, BestForAndroid, Android Headlines, Sleep.com, The Verge, Engadget, 9to5Google, Goals & Progress, Penzu, Atlas Workspace, KapanLagi, Android Central, Gratitude Genie and Android Police. This is an inbox stop-check only; it is not proof that a remote mailbox accepted or delivered every earlier message.

The six clock-marked drafts scheduled for later on 2026-08-03 also returned zero results in exact `in:sent to:` searches for `kristijan.lucic@androidheadlines.com`, `amy@amywilkinson.co`, `victoria.song@theverge.com`, `staff@engadget.com`, `abner@9to5mac.com` and `hello@ilty.co`. They remain scheduled drafts and must be confirmed in Sent after their stated times before any follow-up date is assigned. No duplicate message was sent and no tracker state was advanced.

Opening each of the six drafts then showed Zimbra's authoritative scheduled-send notice: Android Headlines at 14:00, Sleep.com at 15:30, The Verge at 15:45, ILTY at 17:00, Engadget at 17:45 and 9to5Google at 19:30 CEST on 2026-08-03. The draft previews showed the intended recipient aliases and subjects; opening them did not alter, send or unschedule any message.

A read-only Drafts-folder recheck at 08:56 CEST still showed exactly six drafts, labelled `kristijan.lucic`, `amy`, `hello`, `victoria.song`, `abner` and `staff`, matching the six scheduled routes above. No draft had moved to Sent; no draft was opened, edited, sent or unscheduled, and no follow-up date was assigned.

### Mailbox recheck — 2026-08-03 09:16 CEST

The authenticated Zimbra session was rechecked in real Chrome. Exact `in:inbox from:` searches for the seventeen current and recent campaign domains (including Sleepopolis, BestForAndroid, AndroidAyuda, AllThingsAI, Digital Trends, Gratitude Genie, Android Police, Goals & Progress, Penzu, Atlas Workspace, KapanLagi and the six clock-marked recipients) all returned zero results. This remains an inbox stop-check, not proof of remote delivery or publisher acceptance.

The Drafts folder still contained exactly six messages, labelled `kristijan.lucic`, `amy`, `hello`, `victoria.song`, `abner` and `staff`. The Sent folder showed the already confirmed transmissions through Sleepopolis at 08:39 CEST, but none of the six future scheduled drafts had moved to Sent. No draft was opened, edited, sent or unscheduled, and no follow-up date was assigned.

F6S remains a qualified operator, but account creation did not pass the execution gate. Google sign-in did not expose an account chooser in the in-app browser; the email recovery path for `contact@noctalia.app` then required reCAPTCHA. No CAPTCHA was solved or bypassed, no password was invented and no profile was created. The next step requires the user to complete the human verification before the public organization fields can be reviewed.

The authenticated Gmail connector for `thannous@gmail.com` showed no reply from the editorial target domains after 2026-08-01. That check does not cover the separate `contact@noctalia.app` inbox and is not evidence that every form or address is unanswered.

### Mailbox stop-check — 2026-08-03 10:12 CEST

The separate `contact@noctalia.app` Zimbra session was checked again in the real Chrome browser. A combined search for the six clock-marked recipients (Android Headlines, Sleep.com, ILTY, The Verge, 9to5Google and Engadget) returned no result; dedicated searches for delivery-status/bounce terms and unsubscribe or opt-out terms also returned no result. This is a current inbox stop-check only: it does not prove remote delivery, publisher acceptance or a live backlink, and no draft or tracker state was advanced.

### Bounce reconciliation — 2026-08-03 12:17 CEST

A later real-Chrome Spam-folder check found one permanent delivery failure for the earlier AndroidAyuda message. Zimbra displays `Delivery Status Notification (Failure)` from `mailer-daemon@googlemail.com` at 08:10 CEST, addressed to `androidayuda@googlegroups.com`. The body states that the Google Group may not exist, may require membership or may not accept posts; the original-message headers confirm the exact AndroidAyuda recipient and Spanish journal-guide subject.

This is a hard bounce, not a publisher reply, acceptance or backlink. The AndroidAyuda outreach and prospect rows are now `hard_bounce_closed`, their 2026-08-08 follow-up has been removed, and no retry or guessed replacement address is allowed. A replacement can be considered only after a new official contact route passes the same trust and deduplication gates.

### Editorial extension — 2026-08-02

Two additional comparison publishers passed the operator, legal-page and contact-route checks before outreach:

- Individuate.Me: the article names Evgeny Smirnov, PhD, discloses its own-product affiliation, and the legal pages identify 4xxi Software Ltd in England and Wales. One factual Android comparison email was sent to the official `hello@individuate.me` address (Gmail message `19fc367251acc725`).
- Dreamly: the article names Martin Berbesson, whose official app presence identifies him as the EU trader, and the site publishes current Privacy, Terms and support routes. One factual Android comparison email was sent to `hello@dreamly-app.com` (Gmail message `19fc36826b487888`). Dreamly's privacy policy permits commercial use of anonymized aggregated dream data; this is retained as a qualification caveat, and contacting the publisher is not an endorsement of that policy.

Two further publications passed the same checks later on 2026-08-02:

- Elsewhere: the 2025 comparison names Dan Kennedy and discloses that it is written by the Elsewhere team; the current Privacy Policy identifies ELSEWHERE.TO LTD and a Sheffield address, while the official research page publishes `team@elsewhere.to`. One factual update email disclosed Noctalia's comparison CSV as a vendor source rather than independent research (Gmail message `19fc39babffac4d5`).
- Vowise: the July 2026 comparison names Jason Chen, dates its product-source review and says it relies on published documentation rather than laboratory testing of every app. Current Terms identify Zhuhai Dekuai Technology Co., Ltd. in China and the official contact route publishes `support@vowise.com`. One factual Android specialist-journal email was sent there (Gmail message `19fc39bd70c07636`).

ViviDiary was rejected without contact. Its current comparison uses a named author persona and broad hands-on and privacy claims, but no verifiable legal operator, Terms or official editorial contact could be found on the public properties. No recipient was inferred.

CHITTA was rejected without contact because its current article and product copy claim 98% accuracy, precise universal decoding, a 5,000-year-old symbolic system and Oracle guidance. Those claims conflict materially with Noctalia's reflective, non-predictive and non-medical position.

Everi and Hypnos were also rejected without contact after a fresh 2026-08-02 trust review. Everi's comparison discloses that its author developed the product, but its only located privacy notice both claims no personal-data collection and says dream content plus onboarding age and gender are sent to an LLM API; it names an individual without a legal entity or address, so the operator location and non-Russian ownership gate remain unresolved. Hypnos has no apparent Russian-operator signal: Apple identifies its trader at a German address and current public profiles place the named developer in Germany with Dutch nationality. Its editorial route still fails the accuracy gate because the article claims dreams remain entirely on-device with zero collection, while the current Privacy Policy says account, dream, usage and device data may be collected and shared with service providers. Hypnos's Terms also omit a specific governing law and jurisdiction, and its About and Press links currently lead to branded 404 pages. No message or data was submitted to either publisher.

Android Central also passed the 2026-08-02 operator, editorial-standards and official-author-contact gates. The current feature names Namerah Saud Fatmi, Android Central identifies Future PLC as its operator and publishes its editorial standards, and the author's official Android Central-linked X profile publishes a `futurenet.com` address. One factual specialist-journal email was sent there (Gmail message `19fc3d204bde9cb5`). No Russian operator signal or prior Gmail thread was found.

Android Guías and SlashGear then passed the same trust and deduplication gates. Android Guías identifies AB Internet Networks 2008 S.L., its Spanish CIF and address, names the current comparison author and publishes `androidguias@actualidadblog.com`; one Spanish update email was sent (Gmail message `19fc3e97bd835195`). SlashGear identifies Static Media Inc. at a United States address, states its editorial-review independence and exposes `staff@slashgear.com` in current structured contact data; one specialist Android-journal email was sent (Gmail message `19fc3e96d8df1d9f`). Both Noctalia destination pages returned HTTP 200 immediately before send and neither recipient had a prior Gmail thread.

The authenticated Gmail connector nevertheless sent both as `Thanh Chau <thannous@gmail.com>`, not from `contact@noctalia.app`. The two messages are valid deliveries and must not be resent, but further email outreach is paused until the connector itself is authenticated to the intended professional account.

A new Gmail search after that wave found no editorial reply or delivery failure for Android Guías, SlashGear or the six other recently contacted domains. The connector still covers `thannous@gmail.com` only and says nothing about the separate `contact@noctalia.app` inbox. The search did surface a temporary JournPad delivery delay: Gmail reports connection timeouts to both advertised mail-server addresses and continues retrying for 45 hours. This is not a permanent failure, but JournPad must not receive a follow-up unless delivery is confirmed. SearchGun's authorized final follow-up is also temporarily delayed: Gmail reported a new 22-hour retry window on 2026-08-02 against the same timed-out mail server. It is not yet a permanent failure; no additional SearchGun message is allowed.

Gratitude Genie passed the operator-location and contact-route gates. Its current Android-journaling comparison discloses its own-product context, current Terms identify Indie Genie Labs, the Support and Terms pages publish `prashanthvaidya@therunninggenie.com`, and the prior Google Play operator check identifies developer Prashanth Vaidya at a Bengaluru, India address. After an exact Zimbra sent-folder search returned no prior message, one factual future-update suggestion was sent from `contact@noctalia.app` on 2026-08-03 and Zimbra confirmed the send.

Speakwise was rejected without contact. Its current product-owned voice-journaling comparison and legal pages are public, but the Terms identify TN Labs LLC as the Delaware operator while the current Apple App Store listing identifies Setter AI LLC as the developer. This material official-entity conflict fails the accountability gate even though both signals point to the United States and neither supplies a Russian-operator signal.

Frandroid passed the French operator, editorial-independence, topical-fit and contact-route gates. Its official notices identify Humanoid SAS and a Paris address, its About page names the current editorial team and distinguishes editorial coverage from sponsored content, and its contact page exposes a dedicated editorial-suggestion path. One French Android voice-dream-journal suggestion was submitted through that path with `contact@noctalia.app`; no CAPTCHA or commercial route was present, and the page displayed the authoritative confirmation `Votre message a bien été envoyé.` The form asked for a future hands-on or app-guide consideration under full editorial control, without payment, ranking, reciprocal-link or guaranteed-link request.

Clubic was verified as a legitimate French operator but rejected without contact under the no-spend boundary. The current official software-reference page prices a one-year dofollow listing at 1,000 EUR, a visibility pack at 2,000 EUR and an editorial-test pack at 3,000 EUR. No form, phone number, product data or payment was submitted. The transparent commercial terms disprove a free-backlink interpretation without making the service untrustworthy.

Four additional publications were initially researched without contact. Android Headlines identifies a United States publisher and a California address; on 2026-08-03 its automatic security check completed in the user-designated Chrome session without CAPTCHA interaction, and the target article rendered Kristijan Lucic's exact author address in visible text and a `mailto:` control. An exact Zimbra Sent-folder search returned no prior author or general-address message. One factual pitch is now scheduled from `contact@noctalia.app` for 14:00 CEST, but it remains a clock-marked draft until the Sent folder proves delivery. AndroidGuys names its founder and accepts free review requests, but does not publish a current accountable legal entity or address; its Privacy Policy retains an unresolved hosting-country placeholder and the form sits behind a 469-vendor consent layer, so its non-Russian operator status remains unverified. Technical Ustad likewise lacks a verified legal operator and location while its Privacy Policy contains staging and country placeholders. Zapier is accountable, but its current selection criteria explicitly exclude both special-purpose and AI-enhanced journals, making Noctalia a documented editorial mismatch rather than an outreach target.

Sleep.com's dream-journal article remains a qualified future-update target: Sleep.com identifies Mattress Firm Inc., a Houston address, current editorial standards, Terms and Privacy, with no Russian operator signal. The article is dated 2022 and names Amy Wilkinson. Its author profile and About page expose no editorial inbox, and Mattress Firm customer support was correctly rejected as a non-editorial route. A focused current Chrome search instead found Amy's professional site, cross-checked through the matching Brooklyn editor-writer identity, Women's Health work and exact LinkedIn profile; its Contact page directly publishes `amy@amywilkinson.co` for work inquiries. An exact Zimbra Sent-folder search returned no prior message. One factual future-refresh pitch is scheduled from `contact@noctalia.app` for 15:30 CEST, but it remains a clock-marked draft with no follow-up date until the Sent folder proves delivery.

Atlas Workspace supplied another current, methodology-led comparison route. Its June 30 guide names Jet New, discloses Atlas as the publisher's own product, records a 30-day test across four apps and exposes four external citations without `nofollow`. Jet's author page identifies him as founder and directly publishes `jet@atlasworkspace.ai`; the Contact page permits partnership and press messages. The 2026 footer identifies AgentScale AI Pte. Ltd. Although the site's governing-law clause is generic, an independent Singapore registry mirror reports active UEN `202508156C`, Singapore jurisdiction and a registered Singapore address, so the accountable non-Russian operator gate passes with that caveat retained. An exact Zimbra Sent-folder search returned no prior message. One factual Android specialist-use pitch was sent from `contact@noctalia.app` at 03:27 CEST; Zimbra displayed `Le mail a été envoyé.` and the exact subject appears in Sent. This remains outreach only, not a backlink or DR gain.

Two further current product-owned comparisons were qualified in the user-designated Chrome session without contact. Claire Calls exposes a strong direct-link pattern and names founder Shawn Beck, but its Terms identify only “Claire AI Technologies” and Illinois law without an exact legal entity or accountable address; a focused company-and-founder search supplied no independent identity or location evidence. Its contact form also requires Turnstile, so it was rejected before any challenge or data submission. Reflection.app exposes direct followed “Visit Website” links to competitor domains and its legal page identifies Journal Better Inc. at a Wilmington, Delaware address. It is nevertheless paused: founder Dave Radparvar is the same founder presented as Dave Rad in Holstee's comparison, and the Holstee thread opened on 2026-07-31 remains unresolved. No second message was sent through the sister company's public mailbox. This preserves person-level deduplication without discarding a qualified future domain-citation opportunity.

The sixth rendered discovery pass is recorded in [editorial-discovery-wave-6-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-6-2026-08-03.md). ILTY passed the strongest current gate combination: a self-canonical `index, follow` comparison, a declared 30+ day seven-app test, six direct competitor-domain links without `nofollow`, named Colorado founders, an official general-inquiries route and Apple's independent seller identification as SUUR Limited Liability Company. An exact Zimbra Sent-folder search returned no prior ILTY message, so one short factual note is scheduled for 17:00 CEST, or 09:00 in Colorado. Seauton, Habit and Pensio were rejected because their named competitors receive no domain citations. AI Journal App exposes useful direct links but was rejected because its unnamed operator and two inconsistent public contact addresses fail the accountability gate.

DreamStream and Inner Dispatch were rejected without contact under the tightened operator-location gate. DreamStream names a research lead and chooses Delaware law in its Terms, but publishes no accountable legal entity, address or usable editorial route. Inner Dispatch exposes no verifiable operator, Privacy, Terms, address or editorial route. Non-Russian ownership and operations therefore remain unresolved for both sites; no message or data was submitted.

All seven messages sent on 2026-08-02 offer factual reviewer access under full editorial control. They request neither payment, reciprocity, ranking nor a guaranteed link. A sent message remains outreach only: it is not a backlink, referring domain, publication or DR increase unless a live public result is later verified.

IndiePage was also checked against the original "free backlink" claim. It is an established product attributed publicly to Marc Lou, and sampled deployed profiles are indexable, self-canonical and use direct followed outbound links. It is not a free backlink route, however: the official pricing requires a 25 USD one-year pass or a 45 USD lifetime payment to deploy the page, while the Privacy and Terms pages remain dated 21 March 2023 and do not identify a legal entity or address. No account, profile or payment was created. The route is rejected for this sprint without labelling the service fraudulent.

About.me passed the operator and free-plan trust checks, but not the authority-value gate. About.me Inc. offers a public free page; a sampled live profile was HTTP 200, indexable and self-canonical, yet its external website link was explicitly `nofollow`. The Terms also require the user to be an individual acting for personal use rather than on behalf of a third party. No account or brand-only profile was created. A genuine founder profile could be reconsidered for entity discovery, not as a DR backlink tactic.

Carrd is a legitimate free publishing platform operated by Carrd Inc.; sampled pages are HTTP 200, canonical and use followed outbound links. It is not an editorial citation or a startup directory. Publishing a thin Noctalia duplicate solely to manufacture a referring domain would provide little authority and could create brand or canonical confusion, so no account or page was created. Carrd should be reconsidered only if Noctalia has a distinct, user-serving mini-tool or campaign that merits its own page.

Linktree is also a legitimate, current and free platform whose Terms identify Linktree Pty Ltd and allow authorized business use. Noctalia already has active Instagram, TikTok and X channels, so the route became a genuine maintained social hub rather than a standalone profile-stack link. The free `https://linktr.ee/noctaliadreams` profile was created through `contact@noctalia.app`; the user completed the one-time email verification, while the Pro trial and marketing opt-in were skipped and no payment method was added. It links to the official HTTPS site, Google Play and the three verified social handles with a factual non-medical, non-predictive bio.

The logged-out public page is HTTP 200 and self-canonical, and the outbound anchors have no element-level `nofollow`. Its current page-level directive is nevertheless `meta robots="noindex, nofollow"`. The profile is therefore useful for social navigation but excluded from indexable followed and nofollow authority totals until both the directive and actual public indexation are independently reverified.

Mssg.me is not a Russian-operated service according to its current public Terms: they identify Sticktech LLC and an address in Cherkasy, Ukraine, and expressly make the service unavailable in Russia. A sampled public profile was indexable and exposed direct external links without `nofollow`, and the Terms retain a free version. Registration nevertheless requires both a user-chosen password and a Cloudflare Turnstile human check. No password was invented, no challenge was solved or bypassed, and no account was created; the route remains suspended for user action.

Taplink is excluded under the user's non-Russian-operator constraint. Its current official Terms name Taplink LLC without a verifiable company address and state that court cases are governed by current Russian legislation. No account, data or payment was submitted; the route remains rejected unless current official legal documents later establish a non-Russian operator and jurisdiction.

The remaining high-DR profile claims from the original list were audited on 2026-08-02. Crunchbase already has a Google-indexed Noctalia company result with an accurate Android dream-journal description; direct access currently stops at session verification, so its website anchor and link treatment remain unverified and no duplicate profile was created. Behance passed the operator and public-page gates: Adobe Inc. is identified in the United States, sampled topical projects are indexable and self-canonical, and sampled profile website links use `rel="ugc"` without `nofollow`. A substantive Noctalia design case study is field-ready from four owned 1270 × 760 production-screen presentations, but Adobe registration for `contact@noctalia.app` requires a user-chosen password. No password was invented and nothing was uploaded.

The same operator-location gate now applies to editorial prospects, not just profile platforms. Android Police passed through its named article, public guidelines, explicit editorial-suggestions route and Valnet Inc.'s Canadian legal identity. Lifehacker passed through its named hands-on article, Ziff Davis's United States ownership and the author's official no-CAPTCHA form; one factual message was accepted from `contact@noctalia.app`. Android Authority also passed through its named Pixel Journal comparison, Authority Media identity, Canadian address, editorial terms and official General enquiries form. That form's Submit control was clicked exactly once with `contact@noctalia.app`, but the page supplied no success or error acknowledgement and retained every field. Post-action reconciliation then found the earlier 2026-07-31 Android Authority email, making the form click a publisher-level deduplication miss. Delivery is quarantined as unconfirmed; the domain is closed to every retry and follow-up, and the form attempt is not counted as accepted outreach. Apps Tested and Slant were rejected despite topical pages because neither current surface establishes an accountable operator, legal address and non-Russian location strongly enough for outreach.

The next editorial discovery pass kept relevance and publisher policy ahead of host authority. Forbes Vetted is the strongest new prospect: its January 2026 sleep-app guide names McKenzie Dillon, records two weeks of hands-on Oniri testing and reserves a specific dream-journaling category. Forbes Media LLC and its New Jersey address are current official operator evidence. The current author page links Dillon's matching verified LinkedIn profile, but the direct-message route prompts a Premium InMail trial and no public author email is exposed. No address, connection request, trial, payment or outreach was used. TechCrunch also passes the United States operator gate through TechCrunch Media LLC and its California legal address, but its official contact page explicitly refuses pitches and guest-post submissions; the author address published in the Pixel Journal article was therefore not used to bypass the publisher policy. Tech Advisor passes through Foundry and Regent ownership plus its official staff contact page, but the relevant opinion explicitly rejects AI-guided journaling; Noctalia was paused as a thesis and positioning mismatch rather than forced into an authoritative but hostile context.

The professional mailbox is now available in the user-designated Chrome session. Zimbra visibly identified `DEFAULT <contact@noctalia.app>`. Eight qualified messages were confirmed sent on 2026-08-03: AllThingsAI, Digital Trends, Gratitude Genie, Android Police, Goals & Progress, Penzu, Atlas Workspace and KapanLagi. Six deduplicated messages remain scheduled but not sent: Android Headlines at 14:00, Sleep.com at 15:30, The Verge at 15:45, ILTY at 17:00, Engadget at 17:45 and 9to5Google at 19:30 CEST. All six are deliberately excluded from sent counts, and none receives a follow-up date until its clock-marked draft moves into Sent. Targeted inbox and spam searches found no new reply, automatic response, rejection or delivery failure for the campaign routes. KapanLagi has exact Sent-folder proof at 05:27 CEST; repeated inbox and mailer-daemon searches at 05:33 CEST returned no result, and no public link change has been claimed. Every confirmed or scheduled message remains outreach awaiting review rather than a backlink claim.

The fifteenth rendered discovery pass is recorded in [editorial-discovery-wave-15-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-15-2026-08-03.md). Sleepopolis passed the topical, operator and official-press-route gates: its 2023 dream-app article names Molly Nodurft, the current Contact page identifies Sleepopolis/Pillar4 Media in Charlotte, North Carolina, and the current Press page publishes `contact@sleepopolis.com`. Exact Zimbra searches found no prior send or inbound reply, and one factual Android update suggestion was sent from `contact@noctalia.app` at 08:39 CEST; the exact Sent search returned one result with the subject. This remains transmission-only outreach, not delivery, acceptance, publication, a backlink or a DR gain. Sandman remains a qualified hold because its founder review contains direct product-domain citations and MUJO LLC evidence but no current editorial or press route. Mirror, Night Omen, Kelly Bulkeley and Dreams & Stars were excluded before outreach under the documented domain-citation, operator-route or renderability gates.

### Public editorial assets recheck — 2026-08-03 08:50 CEST

The live Chrome session rechecked the three assets used by the current outreach queue. `/en/press` is self-canonical and `index, follow`, shows the July 31 press-kit update, and exposes the public CSV, 71-second walkthrough, screenshots, Google Play listing and `contact@noctalia.app`. `/en/dream-journal-apps` is self-canonical and `index, follow`, shows `Methodology updated August 3, 2026` and links the exact public comparison CSV. `/en/voice-dream-journal` is self-canonical and `index, follow`, with the July 9 voice-capture update. These checks confirm that the assets are publicly reachable and citable; they do not prove a publisher used them, a backlink exists or Ahrefs DR changed.

The isolated worktree then ran `npm run docs:check` at 08:54 CEST after installing the locked dependencies locally. All content-release, manifest, international-SEO, URL-stability, content-hub, image-SEO and docs-shell contracts passed: 1,175 canonical pages, 1,175 sitemap URLs, 1,178 HTML pages, 0 broken internal links and 0 warnings. This is local generated-site validation only; it is not proof that the latest Cloudflare Production build has finished or that any external publisher has linked Noctalia.

### Production deployment stop-check — 2026-08-03 10:25 CEST

The authenticated Cloudflare Pages dashboard shows automatic deployments enabled for `thannous/dreamer` on `master`. Production still points to `f764ebc` (`docs(seo): record docs validation`), while the latest SEO commit `82f55bac0` has deployment ID `8926d68f-5846-4b59-b42a-1ecfde076bcb` and status `Queued`. The public edge consequently still exposes the older press links and no `#citation` section, although the source and local build contain it. No queued deployment was cancelled or manually forced; no production backlink or DR claim was made.

### Post-push Cloudflare edge check — 2026-08-03 09:06 CEST

After commit `8c9951535` reached `origin/master`, a read-only edge check returned `HTTP 200` for `/en/press`, `/en/dream-journal-apps`, `/en/voice-dream-journal`, `/robots.txt` and `/sitemap.xml`; the responses were served through Cloudflare. This proves public reachability only. The commit contains SEO tracking documentation rather than generated site inputs, so neither the edge response nor the push proves that a new site build finished, that the exact commit is live in Cloudflare, or that DR changed.

The eighth rendered discovery pass added one live citation and one source-reclamation route. Google's exact result surfaced Mental Momentum's 2026 research page; rendered Chrome confirms a self-canonical `index, follow` page with one Noctalia source link marked `nofollow`. Current Terms identify Mental Momentum Inc. in Virginia, so the accountable non-Russian gate passes, but the citation is discovery/entity evidence only and required no outreach. KapanLagi's June 29 article cites Noctalia twice and prints the exact water-dream URL in its references without creating any Noctalia anchor. Official KapanLagi pages establish named editorial staff, a Jakarta office, the KLY/EMTEK operator and `redaksi.kapanlagi@kly.id`. After exact Sent-folder deduplication, one short source-attribution request was sent at 05:27 CEST. The article remains an unlinked mention unless and until a live clickable source is independently verified.

The ninth discovery pass found a historical APKPure result, but current direct checks return `HTTP 410` for both the legacy and current profile paths and expose no `noctalia.app` link. APKPure's official developer agreement identifies ELECYBER INTERNATIONAL PTE. LTD. in Singapore, so the non-Russian operator gate passes; the profile itself is retired and has no recoverable link. It is recorded as an unverified historical entity surface and a P2 retired-profile exclusion, with no account, submission or outreach. Evidence is in [editorial-discovery-wave-9-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-9-2026-08-03.md).

The tenth discovery pass expands the KapanLagi reclamation target. In addition to the June 29 article already contacted, six current KapanLagi water-dream pages return `HTTP 200`, repeat the exact `https://noctalia.app/en/blog/water-dreams-meaning` reference and expose zero Noctalia anchors: wallet falling into water, ocean water, murky water, a flooded bathroom, collecting rainwater and drowning in the sea. This is one accountable Indonesian editorial route, not seven separate sends. The existing message remains the only send; the six URLs are queued for the conditional 2026-08-08 follow-up if no reply or live link appears. No backlink or DR gain is claimed until a clickable public result is verified. Evidence is in [editorial-discovery-wave-10-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-10-2026-08-03.md).

A live Chrome recheck at 09:02 CEST reopened the same six exact KapanLagi URLs. Each remained at its requested article URL with the expected title, while a rendered-DOM query again found zero `noctalia.app` anchors. No public link change was observed; the consolidated route and its 2026-08-08 conditional follow-up remain unchanged, and no registry or DR claim was added.

The eleventh discovery pass found no new safe send. Dreams Journal has an active, relevant blog and a public partnership mailbox, but its About, Terms and Privacy pages identify only the brand and no accountable legal entity, address or jurisdiction. Dream Network Journal publishes a submission policy and a named revival team, but its own About page describes a tentative archive with no current editor and no fixed next issue. The university-hosted International Journal of Dream Research is a peer-reviewed research venue, not a commercial app-placement route. These are recorded as two P2 holds and one non-prospect; no email, attachment, account, CAPTCHA or product data was used. Evidence is in [editorial-discovery-wave-11-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-11-2026-08-03.md).

The three data-led additions passed a stricter journalist gate in Chrome. The exact Pixel Journal coverage, current role, official contact route, accountable United States operator and five recent articles were reviewed for 9to5Google's Abner Li, The Verge's Victoria Song and Engadget's Igor Bonifacic. Each pitch is under 150 words and discloses that Noctalia compiled the 11-app dataset and appears in it; the findings are framed as a small, dated review of advertised features rather than market share, product quality or clinical evidence. TechCrunch remained excluded because its official contact policy refuses pitches and guest posts, Zapier remained a documented editorial mismatch, and already-contacted publishers received no duplicate. Evidence and exact copy are in [editorial-discovery-wave-7-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-7-2026-08-03.md).

Dribbble is a legitimate Canadian/US platform, but direct shot rendering and outbound-link treatment could not be verified in the current audit, while paid visibility starts at 48 USD per year; it is deferred rather than used as a duplicate portfolio stack. Chrome Web Store was rejected because it requires an extension, developer registration and a fee. GitHub Pages was rejected as a self-created duplicate of the existing production site and public repository. Gumroad was rejected because no separate digital product or membership is being sold there; an empty commerce profile would not be an editorial citation.

Stripe Climate is not a free backlink route. Stripe's official documentation makes the hosted climate page available to businesses that activate a percentage-of-revenue, fixed monthly or one-time carbon-removal contribution. No Stripe setting, contribution, badge or hosted page was activated: spending is not authorized, and a climate commitment must be a genuine business decision rather than an SEO tactic.

Tracking files:

- `marketing/seo/backlink-results-2026-07-31.csv`: nineteen manually audited surfaces, including six indexable followed pages (one explicitly low-trust), seven indexable nofollow pages (one explicitly low-trust), two nonindexable profiles, one lost historical listing and three search-visible store-derived or entity-profile surfaces whose link treatment remains unverified;
- `marketing/seo/backlink-measurements-2026.csv`: dated authority and visibility snapshots, with evidence scope kept explicit;
- [2026-08-03-external-links-baseline.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/search-console/2026-08-03-external-links-baseline.md): authenticated GSC inventory of 149 external links, eight source domains and four target pages, reconciled to manual link quality;
- `marketing/seo/backlink-prospects-2026-07-31.csv`: 201 researched opportunities: 3 P0 corrections/reclamations, 64 P1 prospects, 133 P2 prospects or exclusions and 1 P3 launch route;
- [editorial-discovery-wave-3-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-3-2026-08-03.md): rendered trust, domain-link and pending-publication decisions for the third editorial discovery pass.
- [editorial-discovery-wave-4-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-4-2026-08-03.md): four current comparison decisions plus the no-credit Ahrefs project-dashboard refresh.
- [editorial-discovery-wave-5-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-5-2026-08-03.md): three current product-owned guide decisions, all rejected at the direct competitor-domain citation gate.
- [editorial-discovery-wave-6-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-6-2026-08-03.md): five current product-owned comparison decisions, including one qualified and scheduled ILTY route plus four evidence-backed exclusions.
- [editorial-discovery-wave-7-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-7-2026-08-03.md): three journalist-qualified, data-led and scheduled pitches plus evidence-backed policy or deduplication exclusions.
- [editorial-discovery-wave-8-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-8-2026-08-03.md): one live nofollow research citation plus one qualified and sent KapanLagi source-reclamation route.
- [editorial-discovery-wave-9-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-9-2026-08-03.md): one historical APKPure profile verified as HTTP 410 and excluded without contact.
- [editorial-discovery-wave-10-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-10-2026-08-03.md): six additional KapanLagi unlinked source mentions consolidated into the existing single follow-up route.
- [editorial-discovery-wave-11-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-11-2026-08-03.md): Dreams Journal and Dream Network Journal holds plus the IJoDR research-venue exclusion; no outreach sent.
- [editorial-discovery-wave-15-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-15-2026-08-03.md): Sleepopolis qualification and sent transmission, Sandman hold, and four fresh search-result exclusions.
- [editorial-discovery-wave-16-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-16-2026-08-03.md): current Android-media triage; TechloMedia and All That SaaS excluded for store-only/nofollow patterns, and three routes held for missing rendered evidence.
- [editorial-discovery-wave-17-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-17-2026-08-03.md): Oneironauts' existing thread was closed after a rendered citation/operator recheck, and Zamnesia was added as a P2 exclusion; no new outreach was sent.
- [editorial-discovery-wave-19-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-19-2026-08-03.md): Best Journaling Apps was held for missing accountable operator/contact evidence and Dreamlusive was held as product support only; no new outreach was sent.
- [editorial-discovery-wave-20-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-20-2026-08-03.md): post-send read-only checks of twenty existing editorial routes found nineteen HTTP 200 pages without a static `noctalia.app` string and one HTTP 403; no publication or backlink was claimed.
- [editorial-discovery-wave-21-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-21-2026-08-03.md): Xataka Android/Webedia España qualification and the Spanish factual draft; the message was transmitted at 00:46 CEST on 2026-08-04 after the user's explicit send instruction, with transmission proof in `marketing/seo/editorial-send-evidence-wave-23-2026-08-04.md`.
- [editorial-discovery-wave-22-2026-08-03.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-22-2026-08-03.md): Andro4all/Difoosion qualification and the Spanish factual draft; the message was transmitted at 00:46 CEST on 2026-08-04 after the user's explicit send instruction, with transmission proof in `marketing/seo/editorial-send-evidence-wave-23-2026-08-04.md`.
- `marketing/seo/editorial-send-evidence-wave-23-2026-08-04.md`: fresh Zimbra duplicate searches, exact Xataka Android and Andro4all send subjects, Sent-folder timestamps and the transmission-only boundary; first follow-ups are gated to 2026-08-09.
- [backlink-measurement-check-2026-08-04-1650.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/backlink-measurement-check-2026-08-04-1650.md): live HTTP recheck of both target routes; Xataka remains 200 with zero Noctalia URLs, while the Andro4all URL redirects to La Razón with zero Noctalia URLs; no backlink or DR gain was observed.
- [editorial-discovery-wave-23-2026-08-04.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-23-2026-08-04.md): deduplicated the current search results against the 164-row register; no new safe non-Russian editorial route passed the operator, contact and link-value gates.
- [editorial-discovery-wave-24-2026-08-04.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-24-2026-08-04.md): qualified the English AndroidOut developer route only as a Russian-network-gated hold, rejected AppAdvice for its iOS-only mismatch, held AppsApk for APK-mirror risk and excluded AppDirectory as a web-app/operator mismatch; no submission or message was sent.
- [editorial-discovery-wave-25-2026-08-04.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-25-2026-08-04.md): qualified AITrendTool as a P1 independent AI-directory route and transmitted the factual email at 18:48 CEST after a fresh duplicate search; AllThingsAI remains waiting and AI Tool Lab remains held because submissions are paused.
- [editorial-discovery-wave-26-2026-08-04.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-26-2026-08-04.md): Italian search triage rejected XANTARMOB as a stale affiliate list with no working contact route and BusinessMakerApp as a currently unavailable template-like route; Oniri was excluded as a product-owned competitor surface. No Russian site, email, account, form, product data or payment was used.
- [editorial-discovery-wave-27-2026-08-04.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-27-2026-08-04.md): rechecked the current Italian AndroidAyuda article but closed the route after the existing Google Group bounce, and transmitted the Everyeye P1 Italian editorial message at 18:49 CEST after a fresh duplicate search.
- [editorial-discovery-wave-28-2026-08-09.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-28-2026-08-09.md): rejected La Razón's store-only nofollow pattern and Androidsis' missing product-domain citations after both passed the accountable Spanish operator gate.
- [editorial-discovery-wave-29-2026-08-09.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-29-2026-08-09.md): rejected four product-comparison routes whose current pages use nofollow competitor links or no external competitor-domain citations.
- [editorial-discovery-wave-30-2026-08-09.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-30-2026-08-09.md): rejected four additional weak routes for store-only links, noindex/nofollow, missing competitor citations or incomplete operator disclosure.
- [editorial-discovery-wave-31-2026-08-09.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-31-2026-08-09.md): rejected Limen at the competitor-citation gate and three directories for reciprocal, paid, nofollow or opaque-operator link models; no account or submission was used.
- `marketing/seo/editorial-send-evidence-wave-28-2026-08-04.md`: records the exact AITrendTool and Everyeye recipients, subjects, duplicate-search stop gate, Zimbra transmission proof and transmission-only boundary; both first follow-ups are gated to 2026-08-09.
- `marketing/seo/backlink-public-asset-deployment-check-2026-08-04.md`: the initial source/edge reconciliation found localized pages still serving 10 July; a 18:19 CEST recheck then confirmed three consecutive current 4 August samples on both the custom domain and `noctalia.pages.dev`, with CI and Vercel success. No manual production deployment or backlink claim was made.
- [backlink-measurement-check-2026-08-04-1721.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/backlink-measurement-check-2026-08-04-1721.md): the fresh read-only 19-row verifier returned the unchanged 6-followed, 4-nofollow, 2-missing-link, 3-non-indexable, 3-HTTP-403 and 1-HTTP-410 summary; no new public referring page or DR movement was claimed.
- [backlink-measurement-check-2026-08-04-1822.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/backlink-measurement-check-2026-08-04-1822.md): a second same-day read-only verifier run returned the unchanged 19-row summary and the same four changed/unreachable surfaces; no new public referring page or DR movement was claimed.
- `marketing/seo/backlink-public-citation-check-2026-08-04-1726.md`: Cloudflare deployment `ced6d2ac` completed and both the custom domain and preview now render the indexable press-kit citation block and CSV; this is a published linkable asset, not an external backlink or DR gain.
- `marketing/seo/backlink-outreach-wave-1-2026-07-31.md`: 39 numbered recipient-specific editorial messages or form dossiers plus replacement route 4R, with current contact routes and a two-follow-up stop policy; routes 32–34 live in the professional-mailbox wave and route 39 is Sleepopolis.
- `marketing/seo/backlink-outreach-wave-2-professional-mailbox-2026-08-03.md`: the exact sent copy, current trust evidence and follow-up dates for Digital Trends, Gratitude Genie and Android Police from `contact@noctalia.app`.
- `marketing/seo/backlink-follow-up-wave-1-2026-08-05.md`: ten thread-specific first replies, one no-send form route, one delivery-gated route and the exact pre-send stop checks.
- `marketing/seo/backlink-follow-up-wave-2-2026-08-08.md`: ten conditional first-follow-up routes, including the consolidated KapanLagi reclamation and Sleepopolis, with exact stop gates and a no-send-until-recheck rule.
- `marketing/seo/backlink-follow-up-wave-3-2026-08-09.md`: the two newly transmitted Spanish editorial routes, each gated by a fresh reply/bounce/live-link check before any follow-up.
- `marketing/seo/backlink-follow-up-wave-4-2026-08-09.md`: the two newly transmitted AITrendTool and Everyeye routes, each gated by a fresh reply/bounce/live-link check before any follow-up.
- `marketing/seo/backlink-outreach-log-2026-07-31.csv`: send, reply, follow-up and live-link state for 49 route records covering 48 unique publishers or directories: the AITrendTool and Everyeye messages are now `initial_sent_waiting` alongside the two Xataka Android/Andro4all messages, with all other states stored row-by-row in the CSV.
- `marketing/seo/directory-submission-pack-wave-3-ai-2026-07-31.md`: one field-ready free Future Tools dossier plus an official-price decision matrix for six paid or reciprocal AI-directory routes.
- `marketing/seo/directory-submission-pack-wave-4-entities-design-2026-08-02.md`: the existing Crunchbase entity audit, a field-ready Behance mobile-product case study and evidence-backed exclusions for Dribbble, Chrome Web Store, GitHub Pages and Gumroad.
- `marketing/seo/directory-submission-pack-wave-5-verified-free-2026-08-02.md`: one sent AllThingsAI dossier, field-ready TinyLaunch and 10words copy, and explicit trust or reciprocity exclusions for four lower-confidence routes.
- `marketing/seo/directory-submission-pack-wave-2-2026-07-31.md`: distinct, field-ready copy and public readiness gates for PitchWall, Launching Next and AI Tools Inc.
- `marketing/seo/product-hunt-launch-pack-2026-07-31.md`: current field requirements, final listing copy, first maker comment, readiness gates and a relative launch-day protocol.
- `marketing/seo/editorial-syndication-pack-2026-07-31.md`: one technical master article, canonical metadata for DEV/Hashnode/Medium and a non-duplicative Substack excerpt.

## Manual backlink audit

| Surface | Public state on 2026-07-31 | Treatment | Next action |
| --- | --- | --- | --- |
| PeerPush | HTTP 200; `index, follow`; self-canonical; Noctalia link has `rel="noopener"` only. | Count as an indexable followed referring page. | Retain and recheck quarterly. |
| JunkStartups | HTTP 200; self-canonical; repeated Noctalia links use `noopener noreferrer` without `nofollow`. | Count as an indexable followed referring page. | Retain and recheck quarterly. |
| Launch Llama | HTTP 200; indexable; self-canonical; the official-site link now uses `noopener noreferrer` without `nofollow`. | Count as a followed referring domain; the June nofollow observation is no longer current. | Retain and monitor for link-policy changes. |
| Good AI Tools | HTTP 200; canonical; Noctalia link is `nofollow`; description still overstates offline analysis and psychological meaning. | Entity/discovery mention only. | Send the factual correction after approval. |
| SaaSHub | Public product corrections are now visible; HTTP 200; self-canonical; `noindex, follow`; primary official-site CTA has empty `rel`, while pricing and footer links are `nofollow`. | The submission produced a real content update, but the profile still does not count as indexed authority. | Do not repeat the request; recheck on 2026-08-24. |
| SaaSHub alternatives | HTTP 200; indexable; self-canonical; one pricing link is `nofollow`, while the official-site CTA has empty `rel`. | Count SaaSHub as a followed referring domain through this page, not through the noindexed main profile. | Retain and recheck on 2026-08-24. |
| Chrome-Stats | Direct automated requests receive Cloudflare 403, but the current public search rendering exposes an explicit Website link to `https://noctalia.app/`. | Link existence and indexability are visible; link attributes remain unverified, so exclude it from followed and nofollow totals. This is a store-derived citation, not a review. | Monitor through public search, not repeated automated requests. |
| AppBrain | HTTP 200; indexable; self-canonical; public website link is `nofollow`; the developer claim is verified. | Count as an entity/discovery citation, not link equity. | Keep the listing accurate; do not treat the verified dashboard or paid promotion offers as additional authority. |
| GitHub README | HTTP 200 and indexable; external Noctalia link is `nofollow`. | Entity/discovery evidence only. | Retain while the repository remains public and accurate. |
| Reddit profile post | Public rendered page is indexed; the Noctalia link uses `rel="noopener nofollow ugc"`; no canonical or `noindex` directive was exposed in the rendered DOM. | User-generated discovery/entity citation only; do not count as followed equity. | Retain as an existing launch record; do not manufacture engagement. |
| Linktree social hub | HTTP 200; self-canonical; direct official-site and Google Play anchors use `noopener noreferrer`, but the page declares `meta robots="noindex, nofollow"`. | Social navigation only; exclude from both indexable followed and nofollow totals. | Maintain only if used by Noctalia's real social channels; recheck robots and public indexation on 2026-08-09. |
| Zearches | HTTP 200 and indexable, but the directory page no longer contains a detectable Noctalia link. | Historical listing is lost; do not count it as live. | Consider one factual resubmission only if the current free route still exists. |

## Strategic conclusion

The fastest path is not more automatically discovered domains. It is a small set of real topical links that Ahrefs can value:

1. two suitable launch directories with indexable product pages;
2. inclusion or review on Android, journaling, sleep and lucid-dreaming publications;
3. citations to deep resources rather than homepage-only links;
4. a reusable comparison dataset that makes editorial citation easier;
5. factual correction and entity disambiguation on existing surfaces.

## Linkable asset created

The five localized dream-journal comparison pages now expose a downloadable, source-labelled 11-app dataset:

- public path after deployment: `https://noctalia.app/data/dream-journal-apps-comparison-2026.csv`
- English citation page: `https://noctalia.app/en/dream-journal-apps`
- source file: `docs-src/static/data/dream-journal-apps-comparison-2026.csv`
- product facts last reviewed: 2026-07-12
- page and compilation update: 2026-07-31
- reuse condition: attribution to Noctalia and a link to the comparison page

The asset is public. `https://noctalia.app/data/dream-journal-apps-comparison-2026.csv` returned HTTP 200 with `text/csv; charset=utf-8` after the production deployment, so it can now be cited in reviewed outreach.

## Submission dossiers

### Uneed

- **Name:** Noctalia
- **Tagline:** Remember dreams before they fade
- **Short description:** Voice-first Android dream journal with guided AI reflection.
- **Long description:** Noctalia helps Android users capture dreams by voice or text before the details fade. It turns each entry into a structured journal record with themes, symbols, generated imagery and follow-up questions for personal reflection. Users can search their journal, revisit recurring patterns and use basic lucid-dreaming tools. Noctalia is designed for journaling and wellbeing, not diagnosis or prediction. A free plan is available; Google Play displays the applicable Noctalia Plus price and eligibility before purchase.
- **Tags:** Android, dream journal, voice notes, journaling, wellbeing, AI reflection, lucid dreaming
- **Category:** Personal life / productivity / mobile app
- **URL:** `https://noctalia.app/en/press`
- **Logo:** `docs-src/static/logo512.png`
- **Screenshots:** the four files under `docs-src/static/screenshot/product-hunt/`
- **Constraint:** the current free-launch rule requires 10 genuine upvotes to remain published. No purchased, exchanged or stranger-solicited votes.

### Microlaunch

- **Tagline:** Capture a dream before it disappears
- **Short description:** An Android-first voice journal for dreams, images and guided reflection.
- **Long description:** Noctalia is an Android-first dream journal for people who want to record a dream while it is still fresh. Capture starts with voice or text, then the app organizes the entry for reflective exploration through possible symbols, themes, generated imagery and follow-up questions. It also supports journal search, recurring-pattern review and basic lucid-dreaming tools. Noctalia does not diagnose, predict or claim universal meanings.
- **Category:** Lifestyle & Health / mobile app
- **URL:** `https://noctalia.app/en/press`
- **CTA:** Try the Android app
- **Constraint:** verify the final price and publication terms immediately before submitting.

### AlternativeTo

- **Name:** Noctalia
- **Category:** Dream journal / personal journal
- **Alternative framing:** Voice-first Android alternative for people comparing DreamApp or Oniri.
- **Description:** Noctalia combines voice and text capture, structured dream entries, possible symbol and theme review, generated imagery, guided follow-up questions and journal search. It is a reflective journaling product rather than a medical, diagnostic or predictive service.
- **URLs:** `https://noctalia.app/en/dreamapp-alternative`, `https://noctalia.app/en/oniri-alternative`
- **Constraint:** resolve the legitimate account flow; do not create duplicate identities.

### AppBrain

- **App:** `com.tanuki75.noctalia`
- **Positioning:** Android-first voice dream journal with structured reflection.
- **Destination:** `https://noctalia.app/en/android-dream-analysis-app`
- **State:** developer claim verified through `contact@noctalia.app`; Noctalia appears under “Your apps in Google Play”. Any Featured Apps or paid-promotion action remains separate and unapproved.

### Second-wave free directories

| Directory | Positioning | Current free-path evidence | Hold condition |
| --- | --- | --- | --- |
| PitchWall | Voice-first Android dream journal with transparent reflection boundaries. | Official submit page exposes a free launch, a stated 30+ day wait and a claimed dofollow backlink. | Account exists, but profile changes failed to persist twice; no product was submitted. OAuth also disclosed newsletter signup, so keep this route paused until the account controls work. |
| Launching Next | Fast morning voice capture for an Android dream journal. | Official form accepts a free submission and describes a permanent product profile, with an approximately three-month queue. | Recheck public pricing/demo readiness and the live outbound-link attributes. |
| AI Tools Inc | AI-assisted dream journaling with published methodology and non-medical limits. | Free Typeform submission accepted on 2026-07-31; the official route states a 30–90 day queue and no guaranteed placement. | Day-10 Google and internal-directory checks expose no public Noctalia listing. Keep pending, do not resubmit or pay, and recheck on 2026-08-30. |

Launching Next remains blocked on a truthful 90-day marketing-budget answer. Reciprocal-link or pay-to-dofollow directories remain excluded from this wave.

### Directory trust check

| Directory | Verified signals | Concrete cautions | Operational decision |
| --- | --- | --- | --- |
| Future Tools | Domain created in 2022; named operator and team; official About, FAQ, Terms and Privacy links; human review and affiliate/sponsorship disclosure; optional newsletter left unchecked. | CAPTCHA requires the user; more than 75% of submissions are rejected; placement and link treatment are not guaranteed. | Acceptable for a free, low-data submission. Form prefilled, not submitted. |
| AI Tools Inc | Domain created in 2024; named founders; official About, Privacy, Terms and affiliate disclosure; public GitHub repository with visible history; official site links to the free Typeform. | Terms still contain `[Your Country/State]`; the free queue is 30–90 days and placement is not guaranteed; audience and authority claims are self-reported. | Acceptable only for public product data and a professional email. Free submission sent; no payment or sensitive data. |
| PitchWall | Domain created in 2023; HTTPS; official privacy/terms/FAQ; limited OAuth profile/email data; privacy policy provides support and deletion routes. | OAuth disclosed newsletter signup; profile changes failed to persist after two saves; account notification/privacy routes exposed no usable controls; traffic, DR and dofollow figures are platform claims. | Pause. Account exists, but no product submission or payment until controls and persistence are reliable. |

The English product walkthrough is public at `https://noctalia.app/video/noctalia-product-walkthrough-en-2026-07.mp4`: 71 seconds, 1920 × 1080, H.264, no audio and 2.7 MB. It uses the four current launch-gallery product screens and an explicit non-medical/non-predictive boundary. The press kit links it and exposes `VideoObject` structured data; the production URL returned HTTP 200 with `video/mp4` and 2,698,770 bytes.

## Outreach templates — prepared, not sent

### A. Existing roundup inclusion

**Subject:** A current Android voice option for your dream-journal comparison

Hi [Name],

I read your [article title], especially the section about [specific point]. I build Noctalia, an Android-first dream journal for voice capture, structured reflection, generated imagery and recurring-pattern review.

It may be useful in your next update because [one audience-specific reason]. I prepared a factual press kit and a dated 11-app comparison dataset so every claim can be checked rather than copied from marketing text:

- Press kit: https://noctalia.app/en/press
- Comparison and methodology: https://noctalia.app/en/dream-journal-apps

The honest limits: Noctalia is Android-first, its advanced lucid-dreaming tools are limited, and its reflections are not medical or predictive. I can provide reviewer access and answer factual questions, while you retain full editorial control.

Would testing it fit a future update?

Thanh Chau
Founder, Noctalia

### B. Source suggestion, without product-placement request

**Subject:** Source suggestion: dated dream-journal app comparison data

Hi [Name],

Your article on [topic] is one of the clearer resources I found on dream journaling. While auditing public claims in this category, I compiled a source-labelled comparison of 11 dream-journal apps covering platforms, voice capture, AI features, export/privacy signals and lucid-dreaming support.

The table and downloadable CSV are here: https://noctalia.app/en/dream-journal-apps

No request for endorsement: I am sharing it as a dated source for any future digital-journaling update. Noctalia publishes the compilation, so that affiliation should be disclosed if you use it. I am also happy to correct or expand any row when you identify stronger official evidence.

Best,
Thanh Chau

### C. Op-ed / methodology pitch

**Subject:** Op-ed: A dream catalog is not a dataset

Hi [Name],

I read your recent work on [specific dream-research or digital-wellness topic]. I would like to propose a 700-word op-ed: “A dream catalog is not a dataset.”

During a source audit of Noctalia, a previously repeated “55,000 dreams” figure could not be reproduced from the public source. We removed it from evidentiary use and published a methodology that separates 150 multilingual editorial symbol records from private journals and clinical research.

The piece would offer three practical rules for reflective AI products: distinguish editorial content from user data, publish provenance before headline numbers, and never present reflective output as diagnosis.

Methodology: https://noctalia.app/en/dream-content-methodology

Would this fit your editorial calendar? You would retain full editorial control.

Thanh Chau

### D. Good AI Tools correction

**Subject:** Factual corrections for the Noctalia listing

Hello Good AI Tools team,

Thank you for listing Noctalia. Could you update three factual points on https://goodaitools.com/ai/noctalia?

- Noctalia can begin capturing a dream offline, but transcription, AI reflection and sync require connectivity.
- The app supports reflection on symbols and emotions; it does not decode a person's subconscious or diagnose emotional health.
- Please describe the output as guided reflection rather than hidden messages or psychological conclusions.

Current product facts and media: https://noctalia.app/en/press
Editorial and data boundaries: https://noctalia.app/en/dream-content-methodology

Thank you,
Thanh Chau
Noctalia
contact@noctalia.app

### E. SaaSHub entity and indexation request

**Subject:** Noctalia app entity and indexation check

Hello SaaSHub team,

Thank you for maintaining https://www.saashub.com/noctalia-app. Could you review two technical issues?

1. The app page currently returns `noindex, follow`, so it cannot act as the public Noctalia app entity in search.
2. Official-site CTAs use inconsistent link attributes, and `/noctalia` refers to an unrelated Linux desktop project.

Could the Android app remain clearly named “Noctalia — Dream Journal” and use one consistent official URL, https://noctalia.app? The current factual press kit is https://noctalia.app/en/press.

Thank you,
Thanh Chau

## Personalization queue

The first outreach wave targets ten reachable editorial recipients. A route that hard-bounces may be replaced once after a fresh trust and contact audit, without retrying or guessing an address:

1. App Charts — actual roundup inclusion and CSV.
2. World of Lucid Dreaming — hands-on developer review with honest lucid-feature limits.
3. Android Authority — Android-first voice workflow.
4. Best Apps for Android — specialist journal use case; official email failed, so Holstee became the verified replacement target.
5. Mattress Miracle — research and non-medical boundary.
6. Dream Studies Portal — provenance op-ed.
7. Sleep Review — product-news/methodology angle.
8. Oneironaut — voice/privacy comparison with explicit cloud-processing caveat.
9. TechRadar — first-person app testing or founder briefing, never a brand-authored article.
10. Tom's Guide — dedicated alternative to general-purpose AI journaling.

The personalized copy and sources live in `marketing/seo/backlink-outreach-wave-1-2026-07-31.md`. Immediately before any send, recheck the target article, current author/editor, contact route and every linked Noctalia URL. If that evidence is not available, do not send.

## Approval-ready external batch

- [x] Submit Noctalia to Uneed — product `44802` is in the free waiting line under account `thannous-6884`, with launch scheduled for 2027-01-08; accurate copy and the public walkthrough video are saved. This is a queued submission, not a live backlink.
- [ ] Submit Noctalia to Microlaunch — current launch route is Pro-only; no spending authorized.
- [x] Send the Good AI Tools factual correction — sent from the verified public developer identity to `submitmatic@gmail.com`; Gmail message `19fb7ec531196fa8`; awaiting publisher update.
- [x] Send the SaaSHub entity/indexation request — public content corrections are visible; the profile remains `noindex, follow` and no separate moderation notice was observed.
- [x] Send one final follow-up in the older SearchGun and Digital.Health threads — sent once with new methodology/eligibility value; no further message without a reply.
- [x] Send outreach wave 1 to ten reachable personalized editorial targets — Best Apps for Android failed with `554 5.7.1 Relay access denied`, so the current, transparent Holstee comparison was verified and contacted once as its replacement. Eight emails plus the accepted App Charts and Dream Studies Portal forms are now in the awaiting-reply state. Dream Studies Portal confirmed the 2026-08-01 submission on-page; no reCAPTCHA bypass occurred. The public CSV gate returns 200.
- [ ] Resolve AlternativeTo account creation through its legitimate current path — correct email identity is available; user-owned password and hCaptcha are still required, then a 7-day account-age wait.
- [x] Claim or verify the AppBrain developer account — the official access email was opened in `contact@noctalia.app`; the developer dashboard now lists `Noctalia: Smart Dream Journal` under “Your apps in Google Play”.

## Execution log — approved A/B/C batch

| Workstream | Result on 2026-07-31 | State |
| --- | --- | --- |
| A — local SEO publication lot | Thirteen scoped SEO commits were ready on `master`; the full release check passed. | Published without staging or modifying the unrelated social-work files. |
| A — production publication | `master` was pushed at commit `7de71bc64d53adf80257fb659f4e12eb669c1d05`; local HEAD, `origin/master` and `git ls-remote` matched. | GitHub Actions run `30635290841` succeeded. Cloudflare Pages production deployment `acb85f4e-de56-4553-9cec-00220aa43115` completed successfully and aliased `https://noctalia.app`. |
| B — SaaSHub | Product name, Android category/entity distinction, official URL consistency and `noindex` review submitted. | Public profile content updated; indexation request remains unresolved because the page is still `noindex, follow`. |
| B — Uneed | Product `44802` was submitted to the free waiting line from account `thannous-6884`; the generated copy was corrected, the public walkthrough video was added and the launch is scheduled for 2027-01-08. | No spend. It remains a queued submission, not a live backlink; the eventual listing requires at least 10 genuine launch-day upvotes to remain published. |
| B — AI Tools Inc | Free Typeform submitted with Noctalia, its public press URL, the submitter name and the professional contact email. | Confirmation received; day-10 public checks found no Google or internal-directory listing. Pending review, no spend, no password or sensitive data, and not a live backlink. |
| B — PitchWall | Google OAuth account created and the free route opened. | Paused before product submission because the profile did not persist after two saves and OAuth disclosed newsletter signup. |
| B — Future Tools | Free submission form prefilled with the approved factual copy; optional newsletter left unchecked. | Paused before submission for the user-owned CAPTCHA; no data was sent. |
| B — Microlaunch | The current New Launch dialog exposes only Pro Launch. | Paused before payment; no spend authorized. |
| B — Good AI Tools | Factual correction sent to `submitmatic@gmail.com` from the verified public developer identity. | Gmail message `19fb7ec531196fa8`; awaiting publisher update. |
| B — SearchGun | One final follow-up added the public methodology and offered an easy close-the-loop response. | Gmail message `19fb83074b0b329f`; Gmail issued a new 22-hour temporary-delay notice on 2026-08-02 after repeated server timeouts. This is not yet a permanent failure; do not send anything else unless the editor replies. |
| B — Digital.Health | One final follow-up asked only whether a clearly non-medical consumer wellness app is eligible. | Gmail message `19fb830a67794116`; stop unless the directory replies. |
| B — editorial wave | Forty-two route records cover forty-one unique publishers or directories: thirty-one are delivered, accepted, acknowledged or waiting after an automatic reply; Android Headlines, Sleep.com, The Verge, ILTY, Engadget and 9to5Google each have one message scheduled but not yet sent; JournPad remains temporarily delayed; Android Authority has one delivered route closed after the duplicate form attempt plus one unconfirmed form record; Best Apps for Android, Know Your Ethos and Dreamz Journal failed and were closed without guessed alternatives. The eight confirmed professional-mailbox sends on 2026-08-03 include AllThingsAI, Digital Trends, Gratitude Genie, Android Police, Goals & Progress, Penzu, Atlas Workspace and the KapanLagi source-reclamation request; Paul Hatton remains away through 2026-08-12. | First verify after 14:00, 15:30, 15:45, 17:00, 17:45 and 19:30 that Android Headlines, Sleep.com, The Verge, ILTY, Engadget and 9to5Google respectively moved from their clock-marked drafts to Sent before assigning any follow-up date. Ten email-thread replies are conditionally due on 2026-08-05 after fresh stop checks; App Charts must not receive a duplicate form and JournPad has no active follow-up date until delivery is confirmed. Dream Studies Portal is due on 2026-08-06, nine confirmed 2026-08-02 contacts on 2026-08-07, and the eight confirmed 2026-08-03 sends on 2026-08-08; TechRadar remains deferred to 2026-08-13. Android Authority is closed to every retry or follow-up. No scheduled or sent message is counted as a backlink. |
| B — trusted-prospect extension | Make Tech Easier passed the Singapore operator and editorial-fit gates but remains unsubmitted behind its cookie-consent choice and human Turnstile. The current blank General Enquiries form is separate from paid reviews and sponsored content; the earlier prefill did not persist. Digital Trends, Gratitude Genie and Android Police passed refreshed topical, operator, non-Russian-location, official-route and professional-mailbox deduplication checks and were sent once from `contact@noctalia.app`. G2 and Capterra remain excluded for B2B eligibility mismatch, Geekflare for a commercial placement route, and ZipDo for unresolved operator, address and free-route evidence. | Three confirmed sends awaiting replies; one user-action route remains paused; four exclusions received no data. Zero spend, reciprocal links, guaranteed-link requests or backlink claims. |
| B — current comparison extension | Claire Calls has a useful followed citation pattern but failed the legal-operator and accountable-location gate and also requires Turnstile. Reflection.app passed the Delaware operator and direct competitor-domain link checks but shares founder Dave Radparvar with Holstee, whose 2026-07-31 thread remains open. | Claire rejected without data; Reflection qualified but paused under person-level deduplication. No message, challenge, form submission or backlink claim. |
| B — verified free-directory extension | AllThingsAI passed the D2X Enterprises LLC, Pennsylvania address, free-route and non-Russian operator gates; one factual dossier was sent from `contact@noctalia.app` and Zimbra confirmed the send. TinyLaunch and 10words also passed, but remain blocked on user-owned professional account credentials. LaunchVault was rejected for a mandatory reciprocal dofollow link; What Launched Today, Firsto and ai-tool.ai failed operator or legal-route verification. | One message awaiting review, two field-ready account-blocked routes and four exclusions. No spend, CAPTCHA bypass, invented password, reciprocal link or live-backlink claim. |
| C — AlternativeTo | Current signup form and its 7-day new-account rule verified; correct email identity available. | Paused for user-owned password and hCaptcha. |
| C — AppBrain | The official access email was opened in the authenticated `contact@noctalia.app` mailbox and the claim link was validated for package `com.tanuki75.noctalia`. | Complete: the developer dashboard lists `Noctalia: Smart Dream Journal` under “Your apps in Google Play”. No promotion or spend was activated. |

Product Hunt now has a complete local launch pack and the pricing/video deployment gate is cleared. A 10:27 CEST Chrome recheck opens the login page rather than a submission draft, so the personal account and account-age gate remain unverified. It remains outside this batch until the walkthrough is uploaded to YouTube with publication approval, the personal account is verified, and a launch date plus genuine feedback cohort are approved; no sign-in, upload, scheduling or publication was performed.

## Measurement

The read-only public verifier was rerun at 08:26 CEST on 2026-08-03 against all 19 rows in `marketing/seo/backlink-results-2026-07-31.csv`. It returned 6 followed, 4 nofollow, 2 missing-link, 3 non-indexable, 3 HTTP 403 and 1 HTTP 410 result. The four changed or unreachable surfaces were Reddit (missing link), Chrome Stats (403), AppBrain (403) and StackScope (non-indexable). Crunchbase's 403 and APKPure's 410 remained their recorded baseline outcomes; no tracker row was modified. These are remote-state observations, not evidence of a new DR gain or a defect introduced by the SEO documentation.

A second read-only verifier run at 08:49 CEST on 2026-08-03 produced the same 19-row summary: 6 followed, 4 nofollow, 2 missing-link, 3 non-indexable, 3 HTTP 403 and 1 HTTP 410. The checker again left `marketing/seo/backlink-results-2026-07-31.csv` untouched. This repeat confirms that the documented public-link state has not changed during the morning; it still does not establish Ahrefs DR movement, editorial acceptance or delivery of any outreach.

A third read-only verifier run at 09:19 CEST returned the same 19-row summary and again left the tracker untouched: 6 followed, 4 nofollow, 2 missing-link, 3 non-indexable, 3 HTTP 403 and 1 HTTP 410. Reddit, Chrome Stats, AppBrain and StackScope remain the changed or unreachable surfaces; no new public backlink was confirmed.

A fourth read-only verifier run at 10:15 CEST returned the same remote-fetch summary. A follow-up rendered Chrome check then separated access-shell evidence from public-page evidence: Reddit still exposes the indexed UGC link with `noopener nofollow ugc`; Chrome-Stats and AppBrain both render public website links with `nofollow`; StackScope renders a self-canonical Noctalia page but no `noctalia.app` anchor, while the automated response is a Cloudflare challenge with `noindex,nofollow`. The four rows were updated with this dated evidence; the reconciled manual totals remain six indexable followed pages, seven indexable nofollow pages and two nonindexable profiles, excluding the unverified or blocked surfaces. No new backlink or DR movement was claimed.

### Ahrefs dashboard refresh — 2026-08-03 09:20 CEST

The authenticated Ahrefs dashboard was refreshed without opening a detailed referring-domain report or consuming a report credit. The Noctalia project `*.noctalia.app/*` shows Health Score `100`, Crawled `1.6K (+32)`, Broken `0`, Blocked `0`, Domain Rating `0`, Referring domains `360 (+130)`, total visitors `6.1K (+4.8K)`, organic traffic `4.2K (+3K)` and organic keywords `894 (+299)`. These are current dashboard aggregates, not proof that 130 domains are new followed editorial links; the public verifier and individual-page evidence remain authoritative for backlink qualification.

The authenticated GSC Links report was also refreshed at 09:22 CEST. It still showed 149 external links from eight source domains to four Noctalia pages (with the visible top rows google.com 89, goodaitools.com 39, saashub.com 14, chrome-stats.com 3 and appbrain.com 1); no GSC export or mutation was performed. This confirms a stable discovery inventory, not new authority equity or DR movement.

### Google index check for editorial assets — 2026-08-03 09:25 CEST

An exact Google `site:` query rendered all three linkable English assets as indexed results: `/en/press` (Noctalia Press Kit), `/en/dream-journal-apps` (Best Dream Journal Apps 2026) and `/en/voice-dream-journal` (Voice Dream Journal App for Android). The snippets matched each page's intended title and topic. This confirms search visibility of the destinations used in outreach; it does not prove an external publisher linked them, that a result will remain stable, or that Ahrefs DR changed.

### Citation-ready dataset reference — 2026-08-03 09:29 CEST

The indexed `/en/dream-journal-apps` asset now exposes a copyable citation block at `/en/dream-journal-apps#citation`, including the dated dataset title, stable URL and a plain-language limitation that the review is not a clinical study, ranking or market-share estimate. The press kit links directly to this anchor so journalists and researchers have a clear attribution path when reusing the CSV. `npm run docs:build` and `npm run docs:check` both passed locally (1,178 HTML pages, 1,175 sitemap URLs, 0 errors and 0 warnings). This improves the destination's editorial usability; it is not a backlink, acceptance or DR claim.

### DEV Community identity gate — 2026-08-03 09:57 CEST

The official DEV sign-in route was opened read-only to determine whether the prepared canonical article could be created under the designated business identity. Google OAuth offered only `thannous@gmail.com` and `cloudtech.webmaster@gmail.com`; `contact@noctalia.app` was not available. No personal account was selected, no DEV account or draft was created, and no publication or backlink claim was made. The DEV route remains blocked until the correct business identity is available and publication is explicitly authorized for that account.

### Cloudflare and scheduled-mail recheck — 2026-08-03 10:33 CEST

The authenticated Cloudflare Pages dashboard was checked again in Chrome. Automatic deployments remain enabled for `thannous/dreamer` on `master`; Production still shows `c0be187` as the active deployment, while the latest SEO commit `cdf32f4` remains `Queued`. A fresh public-page check returned `HTTP 200` for `/en/dream-journal-apps` with the expected self-canonical, `index, follow` robots and `#dataset`, but `#citation` is still absent. The source-side citation block is therefore not yet live at the production edge, and no production backlink or DR gain was claimed.

The authenticated `contact@noctalia.app` Zimbra session was also checked in Chrome with `in:drafts`. It still contains exactly six clock-marked drafts: Android Headlines, Sleep.com, The Verge, ILTY, Engadget and 9to5Google. The current time is before the first scheduled slot at 14:00 CEST, so none was counted as sent and no follow-up date was assigned. The Quality workflow for `cdf32f4` completed successfully; this proves repository validation only and does not override the Cloudflare or mailbox state.

After the tracker-only commit `689e8658e` was pushed to `master`, the Cloudflare dashboard showed `689e865` itself as `Queued` behind the active `c0be187`. A second public check still found `#citation` absent. This confirms the new tracker commit has not yet produced a public-site change; no cancellation or manual deployment was attempted.

### Cloudflare production advancement — 2026-08-03 11:17 CEST

The authenticated Cloudflare Pages dashboard now shows deployment `124dd9c` (`31ce8e38.noctalia.pages.dev`) as the active Production deployment for `master`; automatic deployments remain enabled and the newer tracker commit `0e090b1` is still queued. The public domain and the matching preview both render the comparison page with the 11-app dataset, the downloadable CSV, a self-canonical `https://noctalia.app/en/dream-journal-apps` and `index, follow` robots. Both rendered pages still lack `#citation`, even though the source and local generated output contain that section, so the citation block remains source-side/queued rather than publicly verified. This is a production-asset confirmation only: no external referring page, followed link or Ahrefs DR movement was claimed.

At 11:17 CEST, the authenticated `contact@noctalia.app` Zimbra search `in:drafts` still showed six clock-marked messages for Android Headlines, Sleep.com, The Verge, ILTY, Engadget and 9to5Google. The first scheduled slot is 14:00 CEST; none was sent early and no follow-up date was assigned.

### Public citation asset verified — 2026-08-03 12:02 CEST

The authenticated Cloudflare Pages dashboard was rechecked in Chrome. The `9c8a740` Production deployment now exposes `https://599f47bc.noctalia.pages.dev`; the newer tracker commit `be2515e` remains `Queued`. The public custom domain and the matching preview were fetched again after that promotion and both now contain the citation block. A rendered Chrome check of `https://noctalia.app/en/dream-journal-apps?check=1202` confirmed the self-canonical `https://noctalia.app/en/dream-journal-apps`, `index, follow` robots, `#dataset`, the CSV download link and `#citation` with the heading “How to cite this dataset”. This is a verified public editorial asset and deployment milestone; it is not an external referring page, followed backlink, editorial acceptance or Ahrefs DR gain.

### Cloudflare deployment stop-check — 2026-08-03 14:20 CEST

The authenticated Cloudflare Pages dashboard shows automatic deployments enabled for `thannous/dreamer` on `master`. Production remains `951480b` (`https://6654cd0d.noctalia.pages.dev`) with a successful status. The latest SEO baseline commit `4127cc7f9` has deployment ID `333146b8-427d-4b17-b2b4-42e728aa269d` and status `Loading`/queued in the All deployments list. No cancel, restart or manual promotion was performed. Until that deployment finishes, its production edge status is unverified; this does not affect the recorded Ahrefs/GSC snapshot and does not prove a new public backlink or DR change.

The same Chrome Zimbra session still shows exactly six clock-marked drafts for Android Headlines, Sleep.com, The Verge, ILTY, Engadget and 9to5Google. The current time is before the first scheduled slot at 14:00 CEST, so no message was sent early and no follow-up date was assigned.

### Android Headlines send reconciliation — 2026-08-03 14:25 CEST

The 14:00 CEST slot has now been reconciled in the authenticated Zimbra session. The Android Headlines draft moved to `Sent`; its detail view shows sender `contact@noctalia.app`, the `kristijan.lucic` recipient alias, subject `journal app update` and the scheduled 14:00 timestamp. The Inbox contains no Android Headlines reply and Spam contains no new campaign bounce. This proves transmission only—not remote delivery, editorial acceptance, publication, a live backlink or a DR gain.

Five clock-marked drafts remain scheduled and unsent: Sleep.com at 15:30, The Verge at 15:45, ILTY at 17:00, Engadget at 17:45 and 9to5Google at 19:30 CEST. No follow-up date is assigned to those routes until each later slot is independently confirmed in `Sent`; the first conditional Android Headlines follow-up remains 2026-08-08 after a fresh stop check.

### Full scheduled-wave reconciliation — 2026-08-03 20:53 CEST

The later scheduled slots were reconciled in the authenticated Zimbra session. The Sent folder shows Sleep.com at 15:30, The Verge at 15:45, ILTY at 17:00, Engadget at 17:45 and 9to5Google at 19:30 CEST, with the expected recipient aliases and subjects. Together with the earlier Android Headlines proof, all six scheduled messages are now transmitted. This proves transmission only—not remote delivery, editorial acceptance, publication, a live referring page or a DR gain.

The Inbox contains one relevant automatic reply from Victoria Song at 15:45 stating that she is away from 2026-07-27 through 2026-08-07. Her first conditional follow-up is moved to 2026-08-11 after return and a fresh stop gate. Focused Inbox searches for the Sleep.com, ILTY, Engadget and 9to5Google recipient addresses returned no result. Spam still contains only the previously recorded AndroidAyuda delivery failure at 08:10; no new campaign bounce was found. A 22:36 CEST review opened the unrelated Ade Banji message for classification: it is a generic Gmail visibility solicitation with no named publication, editorial URL, accountable business identity or concrete citation proposal. It was not treated as an editorial response; no reply, link, account or data was sent.

The follow-up pack now contains fifteen conditional routes dated across 2026-08-08 and 2026-08-11. No follow-up was sent in this reconciliation, and no scheduled or transmitted message is counted as a backlink or DR gain.

### Post-send public verification — 2026-08-03 21:06 CEST

The read-only public verifier was rerun after the six transmissions. It checked all 19 tracked referring pages and returned the unchanged summary: 6 followed, 4 nofollow, 2 missing-link, 3 non-indexable, 3 HTTP 403 and 1 HTTP 410 result, with 4 documented mismatches. Direct HTTP checks for `/en/press`, `/en/voice-dream-journal` and `/en/dream-journal-apps` all returned HTTP 200. No new public referring page, link treatment change or DR movement was observed; the Sent messages remain outreach transmission only.

### Follow-up stop-check — 2026-08-09

The public verifier was rerun and remains unchanged at 6 followed, 4 nofollow, 2 missing-link, 3 non-indexable, 3 HTTP 403 and 1 HTTP 410 result. Current Ahrefs dashboard values were not re-read, so the last authenticated DR snapshot remains dated 2026-08-03 rather than being presented as current.

The four routes due on 2026-08-09 received a fresh public-page gate. Xataka Android, AITrendTool and Everyeye expose no current Noctalia citation, but their follow-ups remain blocked because the real Chrome Zimbra tab now shows the login screen and Inbox/Spam cannot be checked. The Andro4all target now redirects to a La Razón article; the original Andro4all follow-up is closed as `closed_target_migrated_to_larazon` because the contacted route no longer controls the verified target. No message, form, account, publication or payment was used. Detailed evidence is in `marketing/seo/backlink-follow-up-stop-check-2026-08-09.md`.

The overdue wave-2 targets were rechecked in the same pass. No new clickable citation was verified; KapanLagi remains an unlinked source mention, Digital Trends remains access-unverified behind HTTP 403, and the other publicly readable targets contain no Noctalia match. These public results do not clear the mailbox gate, so no wave-2 follow-up is eligible while Zimbra is unauthenticated. The Verge remains deferred to 2026-08-11.

The older Gmail wave is no longer mailbox-blocked. Direct reads show no human response in the nine remaining candidate threads, the delivery-failure search found no matching bounce for them, and their current public targets contain no Noctalia citation. World of Lucid Dreaming was readable through the search renderer after a direct HTTP 403. Nine first replies are therefore stop-gate eligible but remain unsent pending explicit authorization: World of Lucid Dreaming, Holstee, Mattress Miracle, Sleep Review, Tom's Guide, DeepJournal, Acuity, CortexOS and Dearly/Brooo. Oneironaut remains closed. JournPad received a final Gmail failure on 2026-08-03 and is now permanently closed without retry.

### Gmail response and PeerPush account evidence — 2026-08-09 14:54 CEST

An authenticated Gmail search found one material human editorial response. Dan Kennedy of Elsewhere replied that his next dream-app comparison is now likely in 2027, that he will reconsider Noctalia, and asked whether an iOS version is planned and whether the journal supports export. Current product evidence supports only an honest limited answer: Noctalia is publicly available on Android, is not currently available on iOS, has no public iOS release date, can share an individual dream card as a JPEG and can back up journal data through an account, but has no full journal PDF, CSV, JSON or archive export. The English press kit now publishes those current facts at `/en/press#current-availability`, creating a stable source for editorial verification without inventing an iOS roadmap commitment. The exact reply is prepared in `marketing/seo/editorial-response-elsewhere-2026-08-09.md`; it remains unsent pending the founder's answer on whether iOS is planned and explicit send authorization. No future follow-up date is retained while a human question is open.

PeerPush's 2026-08-07 monthly account email reports four named AI engines, eight total AI-system reads, 6,302 impressions, 3 upvotes, 1 comment, 2 followers and a top-31% Health & Wellness position. Those figures are retained only as self-reported platform telemetry, not independent proof of AI recommendations, indexation, referral traffic or DR movement. The email footer identifies Kriptonio Technologies d.o.o. in Zagreb, Croatia, which improves the non-Russian location evidence, while the current public Terms still omit a registered entity and address. The existing indexable followed listing is retained; no relaunch, paid promotion, guest-blog purchase, comment, follow, account change or screenshot upload was performed. Three existing 1270 × 760 product screenshots are shortlisted in `marketing/seo/peerpush-account-review-2026-08-09.md` for a future account edit only after explicit authorization.

### Cloudflare deployment queue evidence — 2026-08-09 14:54 CEST

Cloudflare's authenticated Pages API identifies deployment `2b4192db-4e95-4d35-bc05-4bc651bbad77` as the production deployment for commit `c8a5c43a95d606b3cb5b1f38fc7718d3ffa9ed7c` on `master`. It advanced from `queued` to the active `build` stage at 14:55 CEST after initialize and repository clone succeeded. The custom domain still serves version `ea710ef700d4` and the older DreamMirror/DreamNotes CSV source routes. No retry, cancellation, cache purge or manual deployment was used; the Git push and active build are proven, but this SEO source correction is not yet live.

### Gmail wave-5 stop gate — 2026-08-09 14:58 CEST

Five 2026-08-02 Gmail routes now pass both mailbox and public-target stop gates: Individuate, Dreamly, Vowise, Android Central and SlashGear. Each Gmail conversation contains only the original sent message, focused inbound and mailer-daemon searches returned no matching reply or bounce, and each current HTTP 200 target contains no Noctalia citation. One concise first reply per thread is prepared in `marketing/seo/backlink-follow-up-wave-5-2026-08-09.md`; all five remain unsent pending explicit authorization. Android Guías is excluded from the ready batch because its target timed out before a readable body was obtained. Frandroid and Lifehacker remain monitor-only because their original route was a form without a reply thread; no duplicate form submission is prepared.

### Dataset source correction publicly verified — 2026-08-09 15:06 CEST

Cloudflare Pages deployment `2b4192db-4e95-4d35-bc05-4bc651bbad77` completed all queue, initialize, clone, build and deploy stages successfully and now carries the `https://noctalia.app` alias. The public CSV returns HTTP 200 with `content-type: text/csv`, 3,463 bytes and the corrected DreamMirror root plus DreamNotes App Store source, both reviewed 2026-08-09. The rendered English comparison page also exposes both corrected source URLs. The public `version.txt` value did not change and is therefore not used as deployment proof; the Cloudflare deployment record and exact public artifacts are the authoritative evidence. This proves publication of the source correction, not a new external backlink, repository DOI, referral visit or DR gain.

### Public backlink and mailbox refresh — 2026-08-09 15:12 CEST

The read-only 19-row verifier remains unchanged at 6 followed, 4 nofollow, 2 missing-link, 3 non-indexable, 3 HTTP 403 and 1 HTTP 410 result. PeerPush is still HTTP 200, indexable, self-canonical and followed; no tracked followed link was newly lost. Exact-match public searches found no new independently verifiable Noctalia referring page, and the current multilingual comparison results were already represented in the 170-row prospect register.

An authenticated Gmail search after 2026-08-09 found no new campaign reply or delivery failure. The Chrome Zimbra session still opens at the login screen, so Inbox and Spam cannot clear Zimbra-routed follow-ups; its login tab was left open for user handoff. No message, account edit, screenshot upload, publication, payment or license grant was performed. Full evidence is recorded in [backlink-measurement-check-2026-08-09-1512.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/backlink-measurement-check-2026-08-09-1512.md).

### Media-source platform qualification — 2026-08-09

Three new P1 routes were qualified from current official pricing, legal, privacy and community-rule pages: Source of Sources, Qwoted and Featured. All three identify accountable United States operators and addresses, expose a free route and prohibit or strongly constrain irrelevant or fabricated pitches; no Russian operator signal was found. Their intended outcome is an earned journalist or publisher citation rather than a self-created profile backlink.

The truthful founder bio, eligible expertise lanes, exclusion rules, response template and exact external-action gates are prepared in `marketing/seo/media-source-platform-pack-2026-08-09.md`. The central prospect register now covers 173 routes, and `marketing/seo/media-source-platform-prospects-2026-08-09.csv` provides a focused three-row execution extract. No subscription, account, profile, mailbox connection, pitch, query response, publication or payment was performed. Authorization codes are E1 for Source of Sources, E2 for Qwoted and E3 for Featured.

### Search Console external-links refresh — 2026-08-09

The authenticated `sc-domain:noctalia.app` Links report now shows 148 external links from the same eight source domains to the same four Noctalia pages, versus 149 on 2026-08-03. The only aggregate change is SaaSHub from 14 to 13 source pages; all other domain counts are unchanged. The current 13-row drill-down targets the deep comparison page. Separately, the public verifier still sees the indexable followed `https://www.saashub.com/noctalia-app-alternatives` page targeting the homepage, so the one-row decrease does not identify or prove the loss of that audited citation. The prior baseline did not preserve its full 14-row URL list, which prevents an honest identification of the removed row.

Internal links rose from 32,291 to 33,803, but that metric does not measure external authority. This read-only refresh creates no new domain, backlink, message, account, publication or DR claim. Full evidence is recorded in [2026-08-09-external-links-refresh.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/search-console/2026-08-09-external-links-refresh.md).

### Editorial discovery wave 28 — 2026-08-09

The migrated La Razón diary-app roundup and Androidsis' current lucid-dream app guide both pass the accountable Spanish non-Russian operator gate, but fail the domain-citation value gate. La Razón routes all ten app calls to action to Google Play with `nofollow`; Androidsis mentions many products while exposing no clickable external product-domain citation. Neither publisher was contacted, and the old Andro4all outreach was not transferred to La Razón. Full evidence is recorded in [editorial-discovery-wave-28-2026-08-09.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-28-2026-08-09.md); the central prospect register now contains 175 routes.

### PeerPush screenshot enrichment — 2026-08-09 15:55 CEST

The explicitly authorized free PeerPush profile edit is complete. Three existing 1270 × 760 Noctalia gallery assets were uploaded through the current `thannous@gmail.com` account: voice capture, AI interpretation and guided reflection. The public `https://peerpush.com/p/noctalia` page now renders four screenshots in total, including the previous image, while retaining its self-canonical, `index, follow` robots and direct followed Noctalia CTA (`rel="noopener"`).

No name, tagline, description, taxonomy, pricing, MRR, discount or social field was changed. No relaunch, paid placement, guest-blog purchase, social feature, comment or follow was used. This is verified profile enrichment on an already tracked referring page; it is not a new domain, new link, index refresh, AI citation, referral session or DR gain. Detailed evidence and the exact source assets are recorded in `marketing/seo/peerpush-account-review-2026-08-09.md`.

### Fresh Ahrefs authority reading — 2026-08-09 15:58 CEST

The authenticated Ahrefs Noctalia project overview now shows DR 0, 401 referring domains (+147 over 30 days), 4.6K organic traffic (+3.1K) and 932 organic keywords (+280). Compared with the last 2026-08-03 21:50 CEST snapshot, that is 34 more raw referring domains, roughly 0.3K more organic traffic and 34 more organic keywords, but no DR increase. The direct Ahrefs API returned no data because the account has zero remaining API units; the authenticated project card is the current evidence.

The 401-domain figure is an Ahrefs index count, not a verified followed-domain count and not attribution to the backlink sprint. The 15:12 public verifier remains at 6 followed, 4 nofollow, 2 missing-link, 3 non-indexable, 3 HTTP 403 and 1 HTTP 410. The PeerPush screenshot update occurred only minutes before the Ahrefs read and cannot have caused it. Full evidence and the deployment boundary are recorded in [backlink-measurement-check-2026-08-09-1558.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/backlink-measurement-check-2026-08-09-1558.md).

### Media-source platform qualification wave 2 — 2026-08-09

SourceBottle is a new P1 earned-citation route. Current official Terms identify TheSourceBottle Pty Ltd and Australian law, while the Australian Business Register confirms ABN 45 147 880 064. The free-forever plan includes an Expert Profile, basic directory listing, up to ten keywords, media alerts and unlimited self-service call-out responses. Its anti-spam rules prohibit off-topic replies and address harvesting, and no Russian operator signal was found.

A sampled public expert profile returned HTTP 200 and linked the expert's website without `nofollow`, but its signed URL and missing canonical make stable indexation unproven. Signup requires a user-chosen password and human verification, and the Terms assign rights in submitted non-personal contributions. The execution pack therefore permits only a concise factual bio after explicit authorization; no dataset, proprietary article, account, profile, response, payment or verification attempt was used. Authorization code `E4` is documented in `marketing/seo/media-source-platform-pack-2026-08-09.md`. The focused media-source register now covers four P1 platforms.

### Editorial discovery wave 29 — 2026-08-09

Four fresh comparison pages were rejected before contact. Taro's Tarot is operated by a disclosed Delaware company and links eight reviewed product domains, but every one of those anchors is `nofollow`. TodoAndroid identifies AB Internet Networks 2008 S.L. in Spain, yet its relevant Android dream-journal article links no named product domain. Nuju and The Success Diary are product-owned AI-journaling comparisons whose competitor names remain plain text while external links serve only their own products or social profiles. No message, form, account, product data or payment was used. Full evidence is recorded in [editorial-discovery-wave-29-2026-08-09.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-29-2026-08-09.md).

### Earned-media and launch-platform qualification wave — 2026-08-09

HARO is a new P1 earned-citation route. Current official Terms and Privacy identify Terkel, Inc. at a Scottsdale, Arizona address; the free source membership sends up to three weekday journalist-query digests. Rules prohibit off-topic replies, unsolicited product pitches, reporter-data harvesting, attachments and automated accounts. Source membership can also create a public Expert Page across HARO, Featured or related Terkel properties, so authorization code `E5` requires an account-overlap and visibility check before activation. No Russian operator signal was found, and no membership, subscription, profile or reply was created.

BetaList, StartupBase and Peerlist were rejected or paused before external action. BetaList now requires payment for every submission. StartupBase's free route requires reciprocal participation and a site badge but explicitly excludes the backlink, while its $39 tier sells the do-follow link. Peerlist is free and accountable, but only the weekly top five receive a backlink and launch eligibility requires a verified legal-name profile with real photo and potentially Stripe identity data. The central register now contains 184 routes and the focused media-source register contains five P1 platforms. Full evidence and the HARO response checklist are recorded in `marketing/seo/earned-media-and-launch-platform-wave-2026-08-09.md`.

### PeerPush trust closure and free correction queue — 2026-08-09 17:10 CEST

The authenticated monthly email, public listing and account edit form were
re-read without saving a change. The email's screenshot recommendation is stale:
the public and editable galleries both expose four screenshots. The public page
retains its self-canonical, `index, follow` directive and direct followed
Noctalia CTA with `rel="noopener"` only.

The non-Russian trust gate is now independently closed. [Fina
Info.BIZ](https://infobiz.fina.hr/tvrtka/kriptonio-technologies-d-o-o/OIB-74485246028),
the Croatian Financial Agency's business-information surface, lists Kriptonio
Technologies d.o.o. as an active Croatian private micro-company under OIB
`74485246028`, with a Sesvete address and Ivan Pušić as founder and director.
PeerPush's public Terms still fail to name that entity or a concrete governing
jurisdiction and declare paid promotions final and non-refundable, so the
existing free listing is retained while relaunch, guest-blog and promotion
spend remain rejected.

Three account-field improvements are queued behind a fresh explicit edit
authorization: add the verified Google Play URL, replace `Photo Creation` with
the available `Self-Reflection` use case, and review `Hobbyists` against the live
accepted audience taxonomy before choosing any replacement. These are topical
accuracy and conversion improvements to an existing followed page, not a new
referring domain or DR event. No email reply, saved field, relaunch, account
creation, publication or payment was performed. Detailed evidence is recorded
in `marketing/seo/peerpush-account-review-2026-08-09.md`.

### Editorial discovery wave 30 — 2026-08-09

Four fresh routes were rejected before contact. Freeappsforme sends reviewed
apps only to Google Play or the App Store, makes predictive dream claims and
does not disclose an accountable operator; a Yandex endpoint is a cautionary
signal rather than proof of Russian ownership, so the publisher is excluded
under the conservative non-Russian gate. AppsHunter is iOS-only and declares
`noindex,nofollow`. JournalOwl and Life Note are product-owned editorial pages
that name competing apps without linking their developer domains; their public
operator disclosures are also incomplete. No message, form, account, product
data or payment was used. Full evidence is recorded in
[editorial-discovery-wave-30-2026-08-09.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-30-2026-08-09.md); the central prospect
register now contains 188 routes.

### DOI deposit package completion — 2026-08-09

The local Zenodo deposit package now contains the actual 11-record comparison
CSV, verified byte-for-byte against the public tracked source at
`docs-src/static/data/dream-journal-apps-comparison-2026.csv`. Both files are
3,463 bytes and share SHA-256
`c5fc652cf6af20184fc6e5c3c3d3e96ba506c69cb229516301af1380892ff28e`;
the package checksum manifest validates the intended upload filename.

This closes the local assembly gap only. Zenodo's current policies allow
research-artifact deposits by users who hold the appropriate rights, retain
ownership with the depositor, and require a license for publicly available
files. Creating an account or draft, reserving a DOI, approving `CC BY 4.0`,
confirming the public creator and affiliation, and publishing the record all
remain external stop gates. No repository account, draft, DOI, license grant,
upload or publication was created.

### Authenticated Zimbra follow-up gate — 2026-08-09 18:21 CEST

The real Chrome Zimbra session is authenticated as `contact@noctalia.app`.
Exact-domain searches across `Tout le courrier` show only the original sent
conversation for the seventeen currently due open routes. Spam contains the
previously recorded AndroidAyuda permanent failure and no new matching reply,
bounce, opt-out or delivery warning. The Verge's automatic away reply and
BestForAndroid's $249 paid-placement offer remain correctly excluded.

Digital Trends' current July 27, 2026 article also rendered fully in real Chrome
and contains no Noctalia match, clearing the previous HTTP-only access
uncertainty. Combined with the existing public-page checks, fourteen wave-2
routes plus Xataka Android, AITrendTool and Everyeye are now
`followup_1_eligible_awaiting_explicit_authorization`. No message was sent.

Exact original-thread reply copy for all seventeen routes is recorded in
`marketing/seo/backlink-follow-up-zimbra-ready-2026-08-09.md`, ranked into three
tiers. The recommended first batch is limited to six Priority A routes:
KapanLagi, Penzu, Android Police, Xataka Android, AllThingsAI and AITrendTool.
Transmission still requires explicit authorization and a final immediate stop
gate.

### Editorial discovery wave 31 — 2026-08-09

Four newly found routes were rejected before any external action. Limen is
operated by Alture Digital, S.L. in Spain, but its product-owned AI-journaling
comparison gives competing apps no developer-domain links. StartupDirectory's
free dofollow tier requires a reciprocal badge and its no-badge route is paid.
Startup List promises followed listings but discloses no legal operator, country
or concrete jurisdiction. SubmitStartup.io offers nofollow only for free, sells
the dofollow upgrade and does not identify its operator; its six-URL public tool
sitemap also does not substantiate the homepage's `500+` listing claim. No
email, form, account, badge, product data or payment was used. Full evidence is
recorded in [editorial-discovery-wave-31-2026-08-09.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-31-2026-08-09.md); the
central prospect register now contains 192 routes.

### Editorial discovery wave 32 — 2026-08-09

Two current AI-journaling privacy comparisons were rejected before contact.
Dandelion Reflect has a named India-based author, an explicit factual-correction
invitation and a directly relevant July 2026 audit, but every inspected external
source citation is `nofollow`. Daylogue is operated by an accountable California
LLC and its comparison is directly relevant, but all named competing products
remain plain text and the page's only external anchors lead to Daylogue's own
social profiles. Neither page demonstrates a followed competitor-domain citation
path, so no email, form, account, product data or payment was used. Full evidence
is recorded in [editorial-discovery-wave-32-2026-08-09.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-32-2026-08-09.md); the
central prospect register now contains 194 routes.

### Unlinked brand mention reclamation — 2026-08-09

Marika Pech's current French article on precognitive dreams is a new P0 source-
correction route. The exact self-canonical, index-follow page attributes the
unsupported `40–60 %` experience figure to Noctalia in plain text without a
link. Its legal notice identifies Marika Pech as a French auto-entrepreneur in
Castelnau-le-Lez and OVH France as host; no Russian operator signal was found.

Noctalia's cited French source has been corrected to distinguish belief from
self-reported experience, cite the peer-reviewed Valášek and Watt (2015) paper
and remove an unverifiable direct quotation attributed to Caroline Watt. The
reclamation dossier proposes a matching factual correction and asks only that
the existing `Source : Noctalia` attribution link to the corrected article. The
publisher page demonstrates no external editorial source-link pattern, so
acceptance and link treatment remain unknown. No form, email, comment, account
or product data was used; transmission requires explicit authorization after
the corrected Noctalia source is publicly verified. The central register now
contains 195 routes: 3 P0, 63 P1, 128 P2 and 1 P3. Full evidence and unsent copy
are recorded in
`marketing/seo/brand-mention-reclamation-marikapech-2026-08-09.md`.

### Editorial discovery wave 33 — 2026-08-09

Two French pages ranking for precognitive-dream queries were rejected before
contact. Doctissimo's current legal notice identifies MARMITON SAS and the
Reworld Media group in France, and its editorial charter invites factual
corrections; however, every inspected external expert-domain anchor on the exact
article is `nofollow`, while its academic references are plain text.
Sommeil.org is operated by 99 DIGITAL SAS under a current Paris registration
and Levallois-Perret address, but the exact topical article demonstrates no
external editorial source citations. Both pass the accountable non-Russian
operator gate and fail the followed-citation gate. No email, form, account,
comment, product data or payment was used. The central register now contains
197 routes: 3 P0, 63 P1, 130 P2 and 1 P3. Full evidence is recorded in
[editorial-discovery-wave-33-2026-08-09.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-33-2026-08-09.md).

### Execution decision consolidation — 2026-08-09

The prospect and outreach registers were reconciled after a status mismatch was
found. The outreach log correctly contained 31 first follow-ups that had passed
their last recorded stop gates, while nine Gmail wave-1 routes still had stale
`initial_*_waiting` statuses in the prospect register. Those nine status and
verification-date fields now match the outreach evidence; no send timestamp,
response or public-link claim was added.

The next external actions are ranked rather than bundled. A later rendered
link-treatment refresh split the former six-route Priority A batch into three
DR-first follow-ups (`D3A`: KapanLagi, Penzu and AllThingsAI) and three
editorial-visibility follow-ups (`D3B`: Android Police, Xataka Android and
AITrendTool). Penzu exposes direct followed resource links, an ordinary
AllThingsAI directory page exposes a separate followed product-domain link and
KapanLagi already prints the exact Noctalia source across seven pages. By
contrast, the sampled AITrendTool product links are `nofollow`, while the
Android Police and Xataka target pages do not establish a direct
developer-domain pattern.

Elsewhere's human reply remains relationship-ready, but its current Medium
comparison marks inspected product links `ugc nofollow`; it no longer outranks
the `D3A` batch for immediate DR probability. The Marika Pech factual source
correction follows as an unlinked-mention reclamation. The remaining 25 eligible
first follow-ups stay queued, not approved. Free earned-media intake and owned
syndication remain behind separate account or publication authorizations.
PeerPush stays live and free; its current profile corrections are conversion
work, not a new-domain action, and all paid upsells remain rejected. Full
rendered evidence is recorded in
`marketing/seo/backlink-dr-priority-refresh-2026-08-09.md`.

Exact independent authorization language and post-send measurement gates are
recorded in
`marketing/seo/backlink-execution-decision-board-2026-08-09.md`. No email, form,
account, profile, publication, payment or backlink was created by this
consolidation.

### High-DR platform reality check — wave 45 — 2026-08-10

The original viral content-platform list was rechecked against rendered public
pages rather than host DR labels. DEV remains the only P1 owned-publication
route: its sampled self-canonical, Google-discoverable dream-journal article
links the author's live app twice without `nofollow` or `ugc`, and DEV supports
a `canonical_url` back to Noctalia. Substack's sampled dream-app comparison is
also self-canonical and exposes direct followed product links, but no official
per-post canonical override has been verified, so only the prepared excerpt is
retained at P2.

Hashnode is downgraded from P1 to P2. The sampled public post is hosted on a
`hashnode.dev` subdomain rather than `hashnode.com`, and its author-supplied
external links are marked `nofollow ugc`; canonicalized syndication can still
serve audience distribution but should not be sold internally as a DR 88
backlink. Medium remains P2 because every inspected product-domain link in the
current Elsewhere comparison is `ugc nofollow`, despite the page being
self-canonical and indexable. The central register remains at 238 routes and is
now 3 P0, 66 P1, 168 P2 and 1 P3.

No account, draft, post, comment, form, email, attachment, product data,
payment or publication was created. No Russian-operated or Russian-governed
site was opened or promoted. Full rendered evidence is recorded in
`marketing/seo/high-dr-platform-reality-check-wave-45-2026-08-10.md`.

### D3A DR-first follow-ups transmitted — 2026-08-10

The user authorized exactly one first reply in the existing KapanLagi, Penzu
and AllThingsAI threads. A fresh 00:38–00:40 CEST gate found no live Noctalia
anchor on the three public targets, no human reply, bounce, opt-out or delivery
warning in the exact authenticated Zimbra conversations, and no matching Spam
message. KapanLagi still exposed four plain-text Noctalia mentions and zero
anchors; Penzu and AllThingsAI exposed no Noctalia inclusion.

The approved copy was sent without attachments, payment, tracking, reciprocity
or a guaranteed-link request. Zimbra displayed `Le mail a été envoyé` for each
reply, and Sent shows two-message conversations at 00:40 CEST for KapanLagi and
00:41 CEST for Penzu and AllThingsAI. These are three transmissions, not proof
of delivery, acceptance, publication, a backlink, a new referring domain or DR
movement. The next conditional check remains 2026-08-16 and must stop on any
reply, failure, opt-out or verified public citation.

### Editorial discovery wave 34 — 2026-08-09

Three fresh search results were rejected before contact. DreamScribe's current
owner-disclosed roundup names competing apps but links none of their developer
domains; its Terms also fail to identify a legal entity, address or concrete
jurisdiction. Planwiz's indexable guide links only its own product ecosystem,
publishes unsupported numerical claims about recall, anxiety, sleep, lucid
dreaming and PTSD recovery, and leaves its legal `Owner` unidentified.
DreamAndMeaning demonstrates direct external citations and identifies
AccelerMedia LLC at a Jacksonville, Florida address, but its app section uses
store links rather than developer domains and the surrounding site combines
unnamed expert claims, affiliate content, trauma, therapy and prophetic-dream
material that conflicts with Noctalia's non-medical and non-predictive position.

No email, form, account, comment, product data or payment was used. The central
register now contains 200 routes: 3 P0, 63 P1, 133 P2 and 1 P3. Full evidence is
recorded in
[editorial-discovery-wave-34-2026-08-09.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-34-2026-08-09.md).

### Third competitor-alternative destination — 2026-08-09

The directory-readiness audit found only two dedicated competitor-alternative
families. A third, source-linked Dream Journal Ultimate alternative was prepared
in English, French, Spanish, German and Italian after current official-site,
Google Play, App Store, privacy and legal verification. The copy explicitly
credits Dream Journal Ultimate for iOS, its optional Dream Wall, similar-dream
discovery and structured lucid-dreaming tools, while positioning Noctalia only
around its verified Android-first voice-to-reflection workflow.

This clears the three-alternative-page content gate for future directory and
editorial destinations. It is an owned asset, not a backlink or proof of DR
movement. Full evidence and the publication boundary are recorded in
`marketing/seo/dream-journal-ultimate-alternative-asset-2026-08-09.md`.

### D1–D2 approval batch refresh — 2026-08-09

At 22:06 CEST, the authenticated Elsewhere Gmail thread still contained only
Thanh's initial note and Dan Kennedy's human reply asking about iOS and export.
The production press kit remained HTTP 200 and documented Android-only
availability, no announced iOS release date and no full-journal portable export.
The reply was tightened to answer only those facts and remains unsent.

The exact Marika Pech article also remained HTTP 200, self-canonical and
`follow, index`, with the old `40–60 %` claim, the plain-text Noctalia
attribution and no `noctalia.app` anchor. Its named French operator, official
contact route and non-Russian trust gate remained valid. The corrected Noctalia
source was live and exposed the peer-reviewed belief-versus-experience evidence
and DOI. One concise correction request remains unsent.

The independent D1 and D2 authorization text, immediate pre-send gates and
measurement boundary are consolidated in
`marketing/seo/backlink-approval-batch-d1-d2-2026-08-09.md`. No email, form,
account, publication, payment or backlink was created by this refresh.

### Fourth competitor-alternative destination — 2026-08-09

A fourth source-linked alternative family was prepared for DreamKit in English,
French, Spanish, German and Italian. An earlier August 9 Google Play snapshot
showed an established footprint and advertised PDF export, cloud backup, app
locking and reality-check reminders. During the final release check, however,
the same package URL returned HTTP 404 in US and French checks; the former iOS
identifier now resolves to the separate Arcana astrology and tarot product. The
pages treat those store facts as historical and position DreamKit mainly as a
migration case for existing users.

The new family is linked from all five alternatives hubs and included in the
site route, illustration, `llms.txt` and commercial release contracts. No
Russian operator signal was found, but the current DreamKit site does not expose
enough legal-operator information for independent confirmation; Neural Candy
LLC is the US seller of the separate Arcana product. This is an owned
destination, not a backlink or evidence of DR movement. Full evidence is recorded in
`marketing/seo/dreamkit-alternative-asset-2026-08-09.md`.

### DreamKit stale-listicle reclamation candidate — 2026-08-09

The live DreamKit alternative enabled one new evidence-led correction route.
DreamWell's June 2022 comparison remains HTTP 200, self-canonical and
index-follow. It transparently discloses DreamWell's own-product interest,
describes a 50-app hands-on review and links multiple competing developer
domains directly without `nofollow`, but still presents DreamKit as available
on Android and iOS. The former Android package now returns HTTP 404 and the
former iOS ID resolves to the separate Arcana astrology and tarot product.

DreamWell publishes a named team and `hi@dreamwellbewell.com`; its Terms select
Delaware law, and Google Play independently identifies DreamWell, a Public
Benefit Corporation at a Claymont, Delaware address. No Russian operator signal
was found. One short factual correction and optional future-test message is
prepared but unsent in
[editorial-discovery-wave-35-dreamkit-reclamation-2026-08-09.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-35-dreamkit-reclamation-2026-08-09.md).
The central register now contains 201 routes: 3 P0, 64 P1, 133 P2 and 1 P3.
Adding a qualified route creates no backlink or DR movement.

### Editorial discovery wave 36 — 2026-08-10

Two newly surfaced 2026 comparison pages were rejected before contact. Echo's
self-canonical AI-journaling comparison exposes no external product-domain
anchors, while its legal pages identify no entity, address, country or
jurisdiction. Hello Diary's self-canonical comparison links only its own Google
Play listing; its About, Privacy and Terms pages likewise omit an accountable
operator and jurisdiction. Neither route clears both the domain-citation and
non-Russian operator gates. No email, form, account, product data or payment was
used. The central register now contains 204 routes: 3 P0, 64 P1, 136 P2 and 1
P3. Full evidence is recorded in
[editorial-discovery-wave-36-2026-08-10.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-36-2026-08-10.md).

### D3A post-send monitor — 2026-08-10 00:52 CEST

The three public targets remain unchanged and expose no new Noctalia anchor.
Exact authenticated Zimbra searches still return the same two-message
KapanLagi, Penzu and AllThingsAI conversations, with no inbound response; Spam
contains no matching new failure. This read-only check creates no delivery,
acceptance, backlink, referring-domain or DR claim. For the next DR-oriented
authorization, Marika Pech (`D2`) now ranks first because the live page already
contains an unlinked Noctalia attribution; DreamWell (`D5`) follows because its
page directly links competitor domains without `nofollow`, but its 2022 age
reduces update probability.

### D2/D5 authorization readiness — 2026-08-10 01:11 CEST

Real Chrome reconfirmed the public and trust gates for the next two DR-oriented
routes. Marika Pech still contains one unlinked Noctalia attribution and the old
source wording; the corrected Noctalia evidence is already live. DreamWell
still links the removed DreamKit Android package and the iOS ID that now resolves
to Arcana, while directly linking five competitor domains without `nofollow`.
Its current Terms route is `/terms-of-service/`; the old `/terms-of-use/` path
is a not-found page. Exact authenticated Zimbra searches found no prior
conversation with either official recipient. The messages remain unsent and
still require independent D2 and D5 authorization plus a new immediate stop
gate. Full evidence is in
`marketing/seo/backlink-readiness-d2-d5-2026-08-10.md`.

### DR-first follow-up reclassification — 2026-08-10 01:25 CEST

A six-page real-Chrome comparison found two additional clean followed-pattern
routes among the already-contacted publishers. Atlas Workspace and ILTY each
retain a self-canonical `index, follow` comparison with six direct competitor
developer-domain links and no Noctalia citation; their named operator and
official contact evidence remains current, and exact Zimbra searches contain
only the original sent message. Their 62-word and 57-word first replies remain
unsent in a new independent `D7` authorization batch.

World of Lucid Dreaming, Sleep Review and 9to5Google were not promoted because
their inspected target pages expose no comparable developer-domain citation
pattern. The Acuity target now declares a Ripple URL as canonical and exposes
no competitor product-domain anchor; connected Gmail contains only the original
sent message and no matching delivery failure. The legacy Acuity follow-up is
therefore closed, reducing the unsent eligible first-follow-up pool from 28 to
27. Full evidence is in
`marketing/seo/backlink-dr-followup-wave-37-2026-08-10.md`.

### Linkable-asset integrity refresh — 2026-08-10

The public 11-app comparison already exposed a stable index, follow dataset
page, two CSV download links, visible methodology and citation instructions.
The source audit found two reproducibility defects: its copyable citation still
used August 3 while the Dataset schema and refreshed rows used August 9, and
the CSV omitted the table's pricing field. Site sources now add
pricing_signal to all 11 rows, add version and temporal coverage to the
English Dataset schema, and align comparison and press citations across all
five locales. The full build and docs check pass with 1,185 canonical sitemap
URLs, zero broken internal links, zero errors and zero warnings. This improves
the asset before outreach but is not a backlink or DR result. Evidence is in
marketing/seo/backlink-linkable-asset-refresh-2026-08-10.md.

### Editorial discovery wave 38 — 2026-08-10

Seven newly surfaced AI-journaling pages were rejected before contact.
Mindsera, Refalio, Taskade and Rosebud name competitors without linking their
domains; Macaron's only inspected external editorial citation is nofollow; and
ItsMyDream combines anonymous admin authorship with no product-domain links.
Balance Journal is the only page in the pass that gives followed links to
third-party editorial sources. Its Terms and Privacy indicate Poland and EU
law, not Russia, but identify no accountable company, person or address, while
its linked Google Play package and App Store ID both return not-found pages.
No route clears both the trust and link-pattern gates. The central register now
contains 211 routes: 3 P0, 64 P1, 143 P2 and 1 P3. Full evidence is in
[editorial-discovery-wave-38-2026-08-10.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-38-2026-08-10.md).

### Editorial discovery wave 39 — 2026-08-10

The current PitchWall founder profile now persists publicly and is
self-canonical, but it contains only a plain-text Noctalia bio and zero
`noctalia.app` anchors. More importantly, current homepage and sampled product
page website clicks use internal `/out/` redirects marked
`rel="noopener nofollow"`, contradicting the platform's earlier dofollow claim.
Terms select Indian law and Indore courts, so no Russian jurisdiction signal is
present, but they still identify no legal entity or accountable address.
PitchWall is therefore reclassified from P1 to P2 and removed from the
DR-oriented submission queue without submitting a product or changing the
account.

Five additional Google surfaces were rejected before contact. Dazed names
DreamKit in a credible but old feature without demonstrating app
developer-domain citations; Jyotirgamya links apps only to Google Play while
making unsupported high-stakes claims; Appfigures exposes only a transient
similar-app snippet that resolves to an unrelated product; the surfaced Hugging
Face page is a 404; and Appelse sends all inspected app calls to mobile stores
while leaving operator identity and jurisdiction unclear. Full evidence is in
[editorial-discovery-wave-39-2026-08-10.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-39-2026-08-10.md).

The central register now contains 216 routes: 3 P0, 63 P1, 149 P2 and 1 P3.
No live-result row was added because this wave produced no public Noctalia
anchor.

### Authority measurement refresh — 2026-08-10 02:33 CEST

The authenticated Ahrefs overview now reports DR 0.1, 406 referring domains,
453 backlinks, 4.6K organic traffic and 936 organic keywords. Compared with
the 00:19 CEST read, this is `+0.1` DR and `+5` referring domains. Ahrefs splits
the current profile into 8 followed versus 398 not-followed domains; five of
the eight followed domains are labelled `SPAM` in its detailed report.

The public 19-row verifier remains unchanged at 6 followed, 4 nofollow, 2
missing-link, 3 non-indexable, 3 HTTP 403 and 1 HTTP 410. The Ahrefs movement is
therefore recorded as a third-party index change, not attributed to the D3A
emails, the latest deployment or any specific link. Detailed evidence is in
[backlink-measurement-check-2026-08-10-0233.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/backlink-measurement-check-2026-08-10-0233.md).

### D3A post-send monitor — 2026-08-10 02:37 CEST

Exact authenticated Zimbra searches still show one two-message conversation
for KapanLagi, Penzu and AllThingsAI, with no inbound reply, bounce or opt-out.
The public gate is also unchanged: KapanLagi remains an unlinked plain-text
source, Penzu exposes no Noctalia mention or anchor, and neither the AllThingsAI
homepage nor an exact Google site search exposes a Noctalia listing. The
one-time authorized replies were not repeated; all three routes remain
`followup_1_sent_waiting` until the conditional 2026-08-16 check.

### Competitor citation gap wave 40 — 2026-08-10

Ahrefs' free competitor endpoint reconfirmed the current ten-domain project
set, including Oniri and Wakefully, but the account has zero workspace API
units until the 2026-08-16 reset and the authenticated Link Intersect interface
is locked behind the Trial pricing gate. No bypass, plan change or payment was
attempted. Public indexed competitor citations were used only for discovery,
then every page was inspected in real Chrome for canonical, indexability, link
attributes, accountable operator and external-action route.

Two routes initially passed. Dealroom's self-canonical Wakefully profile links
`wakefully.io` directly without `nofollow`; Dealroom.co B.V. is a named Dutch
operator and Terms allow free human accounts and accurate contributions, but
prohibit bots. A field-ready Noctalia dossier therefore leaves legal entity,
headquarters, founding, company-size and funding data for user confirmation and
requires a user-operated account. At 03:46 CEST the user explicitly abandoned
Dealroom; the route is now closed as P2 with no account, demo booking or
contribution. Simone's April 2026 Rosebud review links the
product domain twice without `nofollow`; Agentik SAS, French law and
`hello@simone.app` pass the trust gate. One short French editorial note is ready
but unsent and preserves Noctalia's non-medical boundary.

Six surfaces are excluded: Marie Claire and Madame Figaro are visibly partnered
Médias France commercial content; KingLand charges EUR 25 or EUR 75 for every
public submission package; TrendHunter and MakeUseOf mark the observed product
links nofollow; Fondation FIT is a specific 2022 financing announcement with no
general Noctalia route. The central register now contains 224 routes: 3 P0, 64
P1, 156 P2 and 1 P3. No account, profile, contribution, email, form, attachment,
payment, publication or live Noctalia backlink was created. Full evidence and
the closed `D8A` record and active `D8B` gate are in
`marketing/seo/competitor-citation-gap-wave-40-2026-08-10.md` and
`marketing/seo/backlink-dealroom-simone-ready-2026-08-10.md`.

### Competitor citation gap wave 41 — 2026-08-10

The authenticated Ahrefs subscription endpoint still reports a Trial workspace
with zero API units until the 2026-08-16 reset. A live followed, non-spam
Dream Bible backlink query returned no rows because the unit limit was reached;
no upgrade, pricing flow, bypass or spend was attempted. A focused public
exact-domain search was used only to discover pages, then the strongest
inspectable publisher was audited in real Chrome.

Golden Celestial's current article links `dreambible.com` twice without
`nofollow`, is self-canonical and is governed by Australian law. It nevertheless
fails the operator and brand-safety gates: its legal pages name no entity or
postal address, its writer credentials are not independently verifiable, and
the roundup is dominated by paid psychic services, affiliate recommendations
and predictive claims. The general contact form was inspected but not filled or
submitted. The route is P2 and rejected. The central register now contains 225
routes: 3 P0, 64 P1, 157 P2 and 1 P3. No external action or live Noctalia link
was created. Full evidence is in
`marketing/seo/competitor-citation-gap-wave-41-2026-08-10.md`.

### Competitor citation gap wave 42 — 2026-08-10

A public Sognipedia citation pass found two Italian operators but no safe
DR-first action. IlFaroOnline is an accountable registered Italian publisher
and its current article links `sognipedia.it` twice without `nofollow`, but the
page visibly declares `ARTICOLO SPONSORIZZATO`; the route is paid branded
content and is rejected without contact or spend.

Il Buio in Sala remains an active personal cinema blog with a public contributor
policy, a consistent mailbox and a maintained `Scritti da Voi` archive through
December 2024. Its 2016 Sognipedia contribution does not provide a clean
developer-domain precedent: the live anchor routes through a monetized VigLink
redirect. Six sampled 2024 contributor articles contain no external
non-Blogger article-body links, so the older promise of prominent author links
is not verified by current practice. The route is P2 and paused. A surfaced
Russian BuiltWith result was not opened, and no message, form, account,
attachment, product data, payment or publication was used.

The central register now contains 227 routes: 3 P0, 64 P1, 159 P2 and 1 P3.
Full evidence is in
`marketing/seo/competitor-citation-gap-wave-42-2026-08-10.md`.

### Competitor citation gap wave 43 — 2026-08-10

The Spanish `misabueso.com` pass produced no current linkable editorial route.
The strongest accountable publisher, Paraguayan newspaper Última Hora, keeps a
self-canonical 2007 resource archive but shows the competitor domain only as
plain text. Academic PDFs, presentations, forums and automated analysis pages
were not treated as app-placement opportunities.

The German `traum-deutung.de` pass produced two P1 routes. ANTENNE BAYERN's
self-canonical index-follow guide links two exact competitor symbol pages
without `nofollow`; its legal notice identifies the registered German
broadcaster, named managers, a content-responsible editor, commercial register,
media regulator and `redaktion@antenne.de`. Epigenius' self-canonical
index-follow March 2025 article directly links the competitor and discusses
keeping a dream journal; its legal notice identifies German sole proprietor
Sindy Grambow and the current contact page publishes `info@epigenius.de`.

One factual German note is ready for each route under independent authorization
codes `D9A` and `D9B`. Neither was sent. WMN, UnAuf and MeinBezirk remain P2
because their exact pages name the competitor only in plain text; MeinBezirk is
also a community-contributor surface. The central register now contains 233
routes: 3 P0, 66 P1, 163 P2 and 1 P3. No Russian result was opened and no
message, form, comment, account, attachment, product data, payment or
publication was used. Full evidence and copy are in
`marketing/seo/competitor-citation-gap-wave-43-2026-08-10.md` and
`marketing/seo/backlink-german-editorial-ready-2026-08-10.md`.

### Competitor citation gap wave 44 — 2026-08-10

The four established secondary multilingual benchmarks were audited through
public exact-domain discovery and rendered real-Chrome checks. The only new P1
route is Ràdio Nova's active municipal program De Què Parlem?: three
self-canonical 2021 dream-series articles link `psicologia-online.com` sources
directly without `nofollow`, two recommend keeping a dream journal, and the
site publishes program episodes through June 2026. Privacy and Contact identify
Aitor Bernal Marín at the Vilanova del Camí studios and publish
`dequeparlem@radionova.cat`. Authenticated Zimbra all-mail searches for the
domain and exact recipient returned no result. One Spanish note is prepared as
`D10A` but was not sent.

Four direct-citation surfaces remain P2. Dormi is branded medical
sleep-paralysis copy rather than an app-review route. Galoppo & Charme links 28
Smorfia pages but maps dreams to cabala numbers, luck and winnings. Les Echos'
France Minéraux links sit inside critical pseudoscience reporting unrelated to
Noctalia. Les Écrits on OverBlog links two competitor pages, but the exact
publisher identity, address, non-Russian location and working contact route are
not accountable. The existing About.me exclusion was reconfirmed because the
indexed Smorfia profile exposes no external domain anchor.

The prior Última Hora evidence row was corrected from the nonexistent
`/es/app-diario-de-suenos` 404 to the live, self-canonical
`/es/apps-diario-de-suenos`. The new D10A destination
`/es/diario-de-suenos-por-voz` is also live, self-canonical and `index, follow`.
The central register now contains 238 routes: 3 P0, 67 P1, 167 P2 and 1 P3. No
Russian-owned site was opened and no message, form, comment, account,
attachment, product data, payment or publication was used. Full evidence and
copy are in `marketing/seo/competitor-citation-gap-wave-44-2026-08-10.md` and
`marketing/seo/backlink-spanish-radio-ready-2026-08-10.md`.

### Publication-ready data graphic — 2026-08-10

The public 11-app dataset now has a 1200 × 675 SVG feature snapshot designed
for factual editorial reuse. It visualizes four reproducible normalized
signals, links back to the stable comparison page and is discoverable from the
English press kit. The comparison page exposes the source CSV, methodology,
attribution wording and explicit limitations beside the image; `ImageObject`
schema describes the asset on both destinations. A direct CSV reconciliation
also corrected the pre-existing prose so DreamKit's historical listing signals
are no longer described as values marked exactly `Yes`. This is an owned
linkable asset, not an external referring page, endorsement or DR result. No
third-party account, post, message, form, attachment, payment or publication
was used. Evidence and reuse rules are in
`marketing/seo/linkable-asset-feature-snapshot-2026-08-10.md`.

### Linkable-asset outreach refresh — 2026-08-10 21:30 CEST

A real-Chrome recheck confirmed that Atlas Workspace and ILTY remain the two
best unsent follow-ups for the new asset: each exact comparison is
self-canonical, `index, follow`, contains no Noctalia mention or anchor and
links six competitor domains directly without `nofollow`. Their D7 replies now
use one transparent feature-snapshot link with the CSV and methodology beside
it, disclose that Noctalia compiled and appears in the dataset, and keep
DreamKit's historical evidence explicit. Engadget and 9to5Google follow-up copy
was also aligned to the current dataset version but remains outside DR-first
because their sampled targets expose no comparable developer-domain citation
pattern. D2, D5, D8B, D9A, D9B and D10A keep their more relevant correction,
test or localized angles. No message, form, account, attachment, payment or
publication was used. Evidence is in
`marketing/seo/linkable-asset-outreach-refresh-2026-08-10.md`.

### Editorial discovery wave 46 — 2026-08-10

A focused mainstream-media gap search surfaced exact Pixel Journal or AI
journaling coverage at Mashable, PCMag and How-To Geek. Chrome's site-safety
policy blocked Mashable and PCMag, so neither received a trust, operator or
link-value verdict and no workaround was attempted. How-To Geek's current
self-canonical Pixel Journal article contains no Noctalia mention; its Google
source link is `nofollow` and its product actions are `nofollow sponsored`,
with no followed developer-domain citation. It is closed at P2 before contact.
The broader WIRED result was a hardware roundup and was not promoted. The
central register now contains 239 routes: 3 P0, 66 P1, 169 P2 and 1 P3. No
Russian-operated site, message, form, account, attachment, payment or
publication was used. Full evidence is in
[editorial-discovery-wave-46-2026-08-10.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-46-2026-08-10.md).

### Editorial discovery wave 47 — 2026-08-10

One focused search across the remaining CNET, ZDNET, Ars Technica and WIRED
coverage gaps surfaced WIRED's July 2025 Claude subscriber-livestream replay as
the strongest editorial result. Google's snippet mentions an AI journaling app
and Rosebud, but the rendered static article contains zero Rosebud, journaling,
journal or Noctalia mentions. It is self-canonical and `index, follow`, yet its
12 article links are internal and it exposes zero external product citations.
The route is therefore closed at P2 before operator/contact enrichment. The
central register now contains 240 routes: 3 P0, 66 P1, 170 P2 and 1 P3. No
Russian-operated site, alternate query, paywall bypass, message, form, account,
attachment, payment or publication was used. Full evidence is in
[editorial-discovery-wave-47-2026-08-10.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-47-2026-08-10.md).

### SaaSHub public outcome check — 2026-08-10 22:30 CEST

The July 31 product-change submission has produced a visible public content
update: the main profile now carries Noctalia's accurate Android dream-journal
description, current freemium and Plus pricing, Google Play route, relevant
categories, four screenshots and an officially verified marker. It remains
self-canonical but `noindex, follow`; only the primary official-site CTA has
empty `rel`, while the pricing and footer links are `nofollow`. The separate
alternatives page remains self-canonical, indexable and retains its followed
official-site CTA. This preserves the existing SaaSHub referring domain but is
not a newly acquired backlink or DR gain. No second request, reciprocal badge,
login, payment or promotion was used. Evidence is in
[backlink-measurement-check-2026-08-10-2230.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/backlink-measurement-check-2026-08-10-2230.md).

### AI Tools Inc pending-publication check — 2026-08-10 22:51 CEST

The July 31 free submission remains inside the publisher's stated 30–90 day
review window. An exact Google query for `site:aitools.inc "Noctalia"` returned
no document, and the public AI Tools Inc search returned only the fuzzy `Deep
Nostalgia` result with no Noctalia detail URL or anchor. There is therefore no
public page on which canonical, robots or link treatment can be verified, and
no live-result row is added. This is a pending day-10 state, not a rejection.
Do not resubmit or pay; next public check is 2026-08-30. Evidence is in
[backlink-measurement-check-2026-08-10-2251.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/backlink-measurement-check-2026-08-10-2251.md).

### Clean public baseline — 2026-08-13 00:49 CEST

The sprint now has an isolated worktree based exactly on current
`origin/master` at `553cc4077`. The read-only nineteen-row verifier confirms
that all six tracked followed pages remain reproducible. A real-Chrome
reconciliation restores Reddit as a rendered `nofollow ugc` citation, while
Chrome-Stats and AppBrain remain HTTP 403 and cannot receive a current link-
treatment verdict. Their former nofollow observations are retained as history
but excluded from current authority totals. StackScope is now explicitly
tracked as self-canonical, `noindex, follow` and missing the Noctalia anchor.
The reconciled baseline is therefore 6 followed, 5 nofollow and 3 non-indexable
pages; no new backlink or DR gain is claimed. Dealroom remains closed and no
message, submission, account action, payment or publication was performed.
Evidence is in
[backlink-measurement-check-2026-08-13-0049.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/backlink-measurement-check-2026-08-13-0049.md).

### D2/D5 public stop-gate refresh — 2026-08-13

The two highest-ranked unsent editorial corrections remain factually viable.
Marika Pech still carries the unlinked Noctalia attribution and disputed
40–60 % wording; the corrected French source and accountable French operator
remain live. DreamWell still claims DreamKit is on Android and iOS, links the
now-missing Android package and iOS ID now redirecting to Arcana, and retains a
direct followed competitor-domain pattern. Its public-benefit-corporation,
Delaware-law and official-recipient signals remain live. Connected Gmail has no
matching thread for either route. At 01:27 CEST, authenticated Zimbra searches
scoped to `Tout le courrier` returned no result for both exact recipients and
both prepared subjects; no prior send, reply, bounce, opt-out, draft or delivery
warning was visible. Both current mailbox gates are clear, but each route still
requires its own explicit user authorization and an immediate public and mailbox
recheck before transmission. No email, form, account change, payment or
publication was used.

### D7 followed-pattern stop-gate refresh — 2026-08-13

Atlas Workspace and ILTY remain the strongest already-contacted followed-pattern
routes. Each exact comparison is self-canonical, `index, follow`, contains zero
Noctalia mentions and links six competitor developer domains directly without
`nofollow`. Atlas still names Jet New in Singapore and AgentScale AI Pte. Ltd.
and publishes the founder's address. ILTY still names its two founders and press
address, while Apple's current listing identifies SUUR Limited Liability Company
as developer and seller. No Russian operator signal was found.

The Noctalia 11-app destination remains self-canonical, `index, follow` and
exposes the editable SVG, source CSV and methodology. At 01:57 CEST, exact
authenticated Zimbra `Tout le courrier` searches returned one conversation per
recipient. Each expanded conversation displays `1` and only the original August
3 message; no reply is visible. Both current gates are clear, but neither D7
reply was sent: the independent exact authorization and an immediate repeat
stop gate remain mandatory. Evidence and copy are in
`marketing/seo/backlink-authorization-pack-d7-2026-08-13.md`.

### D7 authorized execution — 2026-08-13

The user authorized one first reply in the existing Atlas Workspace and ILTY
threads. Immediately before transmission, real Chrome reconfirmed both exact
target pages as self-canonical and `index, follow`, with zero Noctalia mentions
and the same six direct competitor-domain links without `nofollow`. The live
Noctalia feature snapshot still exposed its SVG, source CSV and methodology.
Exact authenticated Zimbra `Tout le courrier` searches then showed one original
message per route and no visible reply, failure, opt-out or warning.

One Atlas Workspace reply was transmitted at 02:35 CEST and one ILTY reply at
02:36 CEST. Zimbra displayed `Le mail a été envoyé.` after each action, and the
exact recipient searches then showed one two-message conversation for each
route. No attachment, CC, BCC, tracking, payment, ranking, placement or
guaranteed-link request was used. Both routes move to
`followup_1_sent_waiting`, with no automatic follow-up. This proves transmission
only—not delivery, editorial acceptance, publication, a live backlink, link
treatment or DR movement.

### Editorial discovery wave 48 — 2026-08-13

Seven previously untracked journaling or dream-app domains were inspected in
real Chrome under a direct-domain citation and non-Russian operator gate.
AppGuias is an accountable Spanish publisher but its exact article exposes zero
external links. Jenova identifies Azeroth Inc., Delaware law and a public
contact and uses followed external sources, but it is a competing dream product
whose source-only citation pattern and prophetic/spiritual positioning conflict
with Noctalia. LiveIt, Steal What Works, Bitflap, Marlvel and Mindful Suite fail
earlier because their exact pages link only first-party properties, internal
profiles or Apple/Google storefronts rather than competing developer domains.

All seven routes are P2 rejections. No contact, message, form, account,
attachment, payment or publication was used, and no backlink or DR movement is
claimed. Evidence is in
[editorial-discovery-wave-48-2026-08-13.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-48-2026-08-13.md).

### Editorial discovery wave 49 — 2026-08-13

The next established-publisher pass found no contact-ready route. Tuck's public
dream-app section still links several developer domains directly and its US
operator and contribution form are accountable, but real Chrome exposes a
cross-host canonical to `tuckprod.wpenginepowered.com`; the legacy page is held
as P2 until indexability and freshness are repaired. Yahoo Health's March 2026
team-tested sleep-app review is current, named and directly links products, but
no exact public source-correction or product-testing contact for that desk was
verified. It is also held as P2 rather than contacted through a guessed address
or unrelated route.

The passive Atlas Workspace and ILTY public check found no Noctalia mention on
either current comparison. The Zimbra session has expired to its login screen,
so the mailbox half is indeterminate and no credential was entered. Both routes
remain `followup_1_sent_waiting`; no second automatic follow-up is allowed.
Wave 49 evidence is in
[editorial-discovery-wave-49-2026-08-13.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-49-2026-08-13.md). The register now
contains 249 routes: 3 P0, 66 P1, 179 P2 and 1 P3.

### Editorial discovery wave 50 — 2026-08-13

Established psychology and academic/association discovery produced no new
contact-ready route. PositivePsychology.com publishes an accountable Dutch
operator and a current named-author journaling article, but its four app
citations resolve only to Apple or Google storefronts. Psych Central directly
links product domains and has accountable medical-editorial governance, but its
exact 2022 review requires research-backed mental-health apps and formal
vetting; non-medical Noctalia does not meet that page-specific evidence bar.
Both routes are P2 and neither contact or feedback channel was used.

Authenticated Zimbra `Tout le courrier` searches now show exactly one
two-message conversation for Atlas Workspace and one for ILTY. The latest
visible items are the authorized 02:35 and 02:36 CEST Noctalia follow-ups; no
incoming reply, bounce, opt-out or warning is visible. Both remain
`followup_1_sent_waiting`, and no second automatic follow-up is allowed. This is
mailbox observation only, not delivery, acceptance, publication, backlink or DR
proof. Wave 50 evidence is in
[editorial-discovery-wave-50-2026-08-13.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-50-2026-08-13.md). The register now
contains 251 routes: 3 P0, 66 P1, 181 P2 and 1 P3.

### Editorial discovery wave 51 — 2026-08-13

Real Chrome reconfirmed the public half of the `D2` and `D5` readiness gates.
Marika Pech still publishes the two stale 40–60% statements, one plain-text
Noctalia attribution and zero Noctalia anchors, while the corrected Noctalia
deep source remains current and indexable. DreamWell still names DreamKit four
times, exposes zero Noctalia links and directly links five competing product
domains without `nofollow`; the Noctalia DreamKit-alternative deep source still
documents the 404 and Arcana state. Neither route was sent, and each still
requires its own exact authorization plus an immediate full stop gate.

Three new comparisons failed before contact. MindJrnl has an accountable US
operator but no competing product-domain links on the exact page. Calmevo has a
strong direct-domain pattern but identifies only “Tadas, a European writer”,
without a legal entity, surname, address or jurisdiction. Nemos is an iPhone-
only comparison published by another iPhone product and contains no Android
scope. All three are P2; no form or message was used.

The Chrome mailbox session reached the Roundcube login screen, so no fresh
Atlas Workspace or ILTY reply/bounce/opt-out claim is possible. No credential
was entered. Their last verified state remains `followup_1_sent_waiting` and no
second automatic follow-up is allowed. Wave 51 evidence is in
[editorial-discovery-wave-51-2026-08-13.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-51-2026-08-13.md). The register now
contains 254 routes: 3 P0, 66 P1, 184 P2 and 1 P3.

### Backlink outcome monitor wave 52 — 2026-08-13

The read-only 19-row verifier still observes 6 followed, 4 nofollow, 2 missing-
link, 3 non-indexable, 3 HTTP-403 and 1 HTTP-410 results. Its only changed row
is the already documented Reddit application-shell mismatch; this does not
override the latest rendered `nofollow ugc` link evidence. Fresh exact-domain,
brand/topic and four deep-link searches found no new independently published
Noctalia citation. Direct HTTP checks also found zero Noctalia anchors on the
current self-canonical, indexable Atlas Workspace, ILTY, Marika Pech and
DreamWell pages.

No results row or prospect row was added. The results tracker remains at 19
rows and the prospect register at 254 routes. No new referring domain, topical
editorial link, deep link, traffic result or Ahrefs DR movement is claimed.
Evidence is in
`marketing/seo/backlink-outcome-monitor-wave-52-2026-08-13.md`.

### Editorial discovery wave 53 — 2026-08-13

Three previously untracked multilingual dream-app pages failed before contact.
LECPC's current French article is self-canonical and indexable but names four
apps without linking any product domain; its legal notice identifies only
“Agence Xen” and a Gmail address without entity, registration, address or
jurisdiction. Insiderbits' German article is self-canonical and indexable, but
all inspected app citations are Apple or Google storefront links with
`nofollow`; its Privacy page supplies Brazil but no registered entity or
address. Apps & Tech's Spanish page exposes zero external app links, while the
tested About, Contact and Privacy routes return 404 and no operator is
accountable.

All three are P2 rejections. No contact or account action occurred. Evidence is
in [editorial-discovery-wave-53-2026-08-13.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-53-2026-08-13.md). The register now
contains 257 routes: 3 P0, 66 P1, 187 P2 and 1 P3.

### Editorial discovery and passive outcome check wave 54 — 2026-08-13

Authenticated Zimbra `Tout le courrier` searches still show exactly one
two-message conversation for Atlas Workspace and one for ILTY. Their latest
visible items are the authorized 02:35 and 02:36 CEST Noctalia replies; no
incoming reply, failure, opt-out or warning is visible. Both public comparison
pages return HTTP 200 and expose zero Noctalia mentions. They remain
`followup_1_sent_waiting`, with no second automatic follow-up allowed.

Three new routes failed before contact. Androidworld publishes a current named-
author Android dream-app roundup under accountable Dutch operator BigSpark
B.V., but every inspected app citation points to Google Play. Computer Hoy's
named-author roundup is stale and also links all seven apps only through Google
Play. Gitnux directly links multiple product domains and publishes a human-
reviewed editorial process and official corrections route, but the reviewed
institutional pages do not identify a registered legal entity, address or
governing jurisdiction. All three are P2.

The connected Ahrefs API returned zero remaining units before providing fresh
backlink statistics or DR. No metric value or movement is inferred. Evidence is
in [editorial-discovery-wave-54-2026-08-13.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-54-2026-08-13.md). The register now
contains 260 routes: 3 P0, 66 P1, 190 P2 and 1 P3.

### Editorial discovery and public outcome check wave 55 — 2026-08-13

The 19-row public verifier remains at 6 followed, 4 nofollow, 2 missing-link,
3 non-indexable, 3 HTTP-403 and 1 HTTP-410 results. The existing Reddit static-
shell mismatch does not override its latest rendered `nofollow ugc` evidence,
and no fresh Noctalia citation was found on contacted exact pages.

IASD is the only new P1 route. DreamTime accepts long-form work on all aspects
of dreaming under named editors, while IASD's public 2025 conference program
contains a direct clickable `elsewhere.to` product-domain precedent. Because
DreamTime describes itself as a forum for IASD members, a separately authorized
query must first confirm eligibility and external-link treatment; no article,
attachment, membership or payment was submitted. HowToLucid is P2 because its
stale exact review links only to iTunes and its brand claims conflict with
Noctalia's boundaries. Lucid Dream Society is P2 because the exact route is now
404/noindex, its historical citation was Google Play only and its accountable
operator remains unverified.

Evidence is in
[editorial-discovery-wave-55-2026-08-13.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-55-2026-08-13.md). The register now
contains 263 routes: 3 P0, 67 P1, 192 P2 and 1 P3. No message, form, account,
membership, attachment, payment or publication action occurred.

### Editorial discovery wave 56 — 2026-08-13

Four routes failed before contact. Sleep Review has an accountable free news
route, but its current guidelines generally exclude consumer-only software and
explicitly omit product-page links. The University of Nebraska page directly
links several sleep-app developer domains, but is a clinical sleep-treatment
and monitoring resource with no official editorial suggestion route for a
dream journal. Oneirica's current, tightly topical article cites DOI research
sources rather than product domains and exposes no verified accountable
operator. Dream x Engineering has an identifiable MIT Media Lab-linked team,
but its hostname currently fails valid TLS, its indexed material is stale and
its invitation is limited to research news and publications.

All four are P2 rejections. Evidence is in
[editorial-discovery-wave-56-2026-08-13.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-56-2026-08-13.md). The register now
contains 267 routes: 3 P0, 67 P1, 196 P2 and 1 P3. No external action occurred
and no new backlink, deep link, traffic result or Ahrefs DR movement is proved.

### Editorial discovery wave 57 — 2026-08-13

Two independently accountable dreamwork routes pass the strict product-domain
precedent gate. Genevieve Camp's current, self-canonical Elsewhere review
directly links several `elsewhere.to/dream/*` pages without a declared `rel`
value. Dream Revolution's Wake TF Up podcast previously interviewed Elsewhere's
co-founders for 58 minutes and its public episode notes directly link
`elsewhere.to`. Both are P1 prepared but unsent, and each requires a separate
exact authorization plus an immediate stop gate.

Personal Development Apps is P2: its current named-author journaling comparison
links only internal reviews, while its institutional pages identify no legal
entity, address or jurisdiction and its named staff could not be independently
verified. Evidence is in
[editorial-discovery-wave-57-2026-08-13.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-57-2026-08-13.md). The register now
contains 270 routes: 3 P0, 69 P1, 197 P2 and 1 P3. No external action or new
backlink outcome occurred.

### Editorial discovery wave 58 — 2026-08-13

KSQD / The Dream Journal is the only new P1 route. Its self-canonical,
indexable DreamWell founder episode directly links `DreamWellBeWell.com` with
`rel="noopener"` and no `nofollow`, `ugc` or `sponsored` value. The show remains
active in 2026; accountable California nonprofit Natural Bridges Media and host
Katherine Bell publish official identity and contact evidence. The route is
prepared but unsent and requires its own exact authorization plus an immediate
stop gate.

The Dream World Podcast is P2 because its current resource page names Oniri
without a product-domain anchor and Oniri's official blog identifies the host
as an Oniri author, so this is not an independent comparable citation
precedent. DreamFlux is P2 because its search-cached direct Oniri citation is
not currently reproducible on a stable public surface: a fresh strict fetch
returned HTTP 521 with `noindex, nofollow` and no canonical.

Evidence is in
[editorial-discovery-wave-58-2026-08-13.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-58-2026-08-13.md). The register now
contains 273 routes: 3 P0, 70 P1, 199 P2 and 1 P3. No external action or new
backlink outcome occurred.

### Editorial discovery wave 59 — 2026-08-13

Skeptical Inquirer is the only new P1 route. Its self-canonical, indexable
Richard Wiseman interview directly links `dreamonapp.com` without a declared
`rel` value. Its accountable US nonprofit operator, named editors and current
guidelines are public, and the guidelines allow a query before submission. A
future query must disclose Noctalia's compiler and product role and remain an
evidence-led fit check; no manuscript or attachment is prepared or authorized.

The Dream Boat / Dream Research Institute is P2 because its official contact
page expressly rejects promotional requests despite a topical Elsewhere
episode and direct product citation in distributed show notes. The Sigmund
Freud Museum Vienna is P2 because its indexable 2024 Elsewhere presentation
page and archive contain no direct `elsewhere.to` anchor.

Evidence is in
[editorial-discovery-wave-59-2026-08-13.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-59-2026-08-13.md). The register now
contains 276 routes: 3 P0, 71 P1, 201 P2 and 1 P3. No external action or new
backlink outcome occurred.

### Editorial discovery wave 60 — 2026-08-14

Scott Britton / PsyMed is the only new P1 route. The self-canonical, indexable
startup landscape has a dedicated Dreamwork section that directly links
`shapedream.co` and `oniri.io` without declared `rel` values and invites
builders in the covered field to reach out. The named author is accountable
through his official site plus independent Salesforce and Salesforce Ventures
records. A future note may offer the dated Noctalia snapshot as a factual
update only; it must not request inclusion, ranking, anchor text or a link.

Refinery29 is P2 because its direct DreamOn precedent is from 2014, explicitly
`nofollow`, and no compatible current general editorial route was found. Lucid
Dreaming Experience is P2 because its live Lucidity article exposes no direct
product-domain anchor despite the quarterly's active 2026 submission program
and accountable US publication details.

Evidence is in
[editorial-discovery-wave-60-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-60-2026-08-14.md). The register now
contains 279 routes: 3 P0, 72 P1, 203 P2 and 1 P3. No external action or new
backlink outcome occurred.

### Editorial discovery wave 61 — 2026-08-14

Fast Company is the only new P1 route. Its still-public 2012 hands-on Dream:ON
review directly links `dreamonapp.com`, while its current masthead and author
page keep Mark Wilson on the product-design, UX and AI beat and publish his
official email. A future note may offer the dated 11-app snapshot only as
transparent source material for a retrospective on the evolution of dream-app
design; it must disclose Noctalia's compiler and product role and must not ask
for coverage, ranking, anchor text or a link.

The Guardian is P2 because its highly relevant 2025 AI dream-app essay exposes
no direct product-domain citation or official named-writer route; its separate
direct Dream:ON precedent is fourteen years old. Superinteressante is P2
because its direct Dream:ON link is from 2014 and its current masthead exposes
no compatible editorial suggestion route despite active dream-science
coverage.

Evidence is in
[editorial-discovery-wave-61-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-61-2026-08-14.md). The register now
contains 282 routes: 3 P0, 73 P1, 205 P2 and 1 P3. No external action or new
backlink outcome occurred.

### Editorial discovery wave 62 — 2026-08-14

No new route passed the strict P1 gate. NextPit's live hands-on Oniri review
and träumen.org's detailed Awoken review link only to app stores, not directly
to a comparable product domain. SZ Magazin's current psychologist-led test of
eight mood trackers is strongly adjacent but exposes no direct product-domain
or store citation. All three publishers have identifiable non-Russian European
operators, but operator trust cannot replace the citation-precedent gate.

A passive real-Chrome mailbox check found the Atlas Workspace and ILTY threads
unchanged at two messages each, with Noctalia's first follow-up still the latest
visible item and no response, bounce, opt-out or warning. Fresh public fetches
returned HTTP 200, self-canonical index-follow articles and no Noctalia
citation. Both routes remain `followup_1_sent_waiting`; no second follow-up is
authorized or scheduled.

Evidence is in
[editorial-discovery-wave-62-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-62-2026-08-14.md). The register now
contains 285 routes: 3 P0, 73 P1, 208 P2 and 1 P3. No external action or new
backlink outcome occurred.

### Editorial discovery wave 63 — 2026-08-14

No new route passed the strict P1 gate. VICE's live first-person lucid-app test
directly links Dream:ON, but the precedent is ten years old and its current
official route is for original writer pitches rather than product or dataset
notes. Authority Magazine's Oniri interview currently returns HTTP 403 with a
`noindex, nofollow` challenge, preventing fresh verification of the exact page,
direct product link, operator and compatible editorial route.

Wake TF Up / Dream Revolution and Forbes were deduplicated against existing
publisher routes. Evidence is in
[editorial-discovery-wave-63-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-63-2026-08-14.md). The register now
contains 287 routes: 3 P0, 73 P1, 210 P2 and 1 P3. No external action or new
backlink outcome occurred.

### Editorial discovery wave 64 and D11 authorization pack — 2026-08-14

No new route passed the strict P1 gate. Harvard SEAS's live 2018 student-founder
feature directly links uDreamed, but its age, institutional-student context and
article-specific press contact do not establish a current outside-product
editorial route. Other relevant results were existing publisher routes,
product-owned comparisons, storefronts or UGC and were not duplicated.

Fresh public checks revalidated IASD DreamTime and Skeptical Inquirer as the
strongest small authorization lot among existing unsent P1 routes. The exact
D11 fit queries disclose Noctalia's compiler and product role, attach no
manuscript and request no coverage, ranking, anchor, `dofollow`, placement or
link. They remain unsent pending exact authorization and separate immediate
stop gates.

Evidence is in [editorial-discovery-wave-64-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-64-2026-08-14.md) and
`marketing/seo/backlink-authorization-pack-d11-2026-08-14.md`. The register now
contains 288 routes: 3 P0, 73 P1, 211 P2 and 1 P3. No external action or new
backlink outcome occurred.

### Editorial discovery wave 65 and D12 authorization pack — 2026-08-14

Woman & Home is one new P1 route. Its current sleep-app guide is HTTP 200,
self-canonical and indexable, directly links multiple comparable product
domains and names the current Health Channel Editor. Future Publishing Limited,
its UK registration, London address, editorial standards and official contact
convention are public; Grace Walsh's author page exposes her exact official
address. D12 offers the dated Noctalia snapshot as an adjacent source for a
future update while explicitly separating dream journaling from sleep
treatment or measurement. It remains unsent pending exact authorization and an
immediate public and authenticated-mailbox stop gate.

A passive real-Chrome mailbox check could not inspect Atlas Workspace or ILTY:
OVH displayed its login page, so the result is indeterminate rather than a
verified no-op. No second follow-up is authorized. Fresh exact-brand searches
found no new independent Noctalia citation. Evidence is in
[editorial-discovery-wave-65-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-65-2026-08-14.md) and
`marketing/seo/backlink-authorization-pack-d12-2026-08-14.md`. The register now
contains 289 routes: 3 P0, 74 P1, 211 P2 and 1 P3. No external action or new
backlink outcome occurred.

### Editorial discovery wave 66 and D13 authorization pack — 2026-08-14

Women's Health is one new P1 route. Its current mental-health app guide is HTTP
200, self-canonical and `index, follow`, and directly links `calm.com` without
an affiliate redirect. The publication identifies Hearst Magazines, its New
York address, current editorial team, reporting standards and editorial
independence; its About page explicitly accepts editorial ideas at
`whsubmissions@hearst.com`. D13 offers the dated Noctalia snapshot as a
transparent source for a future app-guide update, while separating dream
journaling from diagnosis or sleep treatment. It remains unsent pending exact
authorization and an immediate public and authenticated-mailbox stop gate.

Healthline, Prevention and Good Housekeeping are P2. Healthline's published
reader route is for corrections rather than outside-product ideas. Prevention's
current Calm precedent uses an affiliate redirect, and Good Housekeeping's
app-guide links are `nofollow` affiliate redirects to store pages. Evidence is
in [editorial-discovery-wave-66-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-66-2026-08-14.md) and
`marketing/seo/backlink-authorization-pack-d13-2026-08-14.md`. The register now
contains 293 routes: 3 P0, 75 P1, 214 P2 and 1 P3. No external action or new
backlink outcome occurred.

### Editorial discovery wave 67 — 2026-08-14

No new P1 route passed every gate. The Independent's live mindfulness-app guide
is indexable and directly links several comparable product domains, but current
Companies House records retain Evgeny Lebedev as a director and register
Sovereignty Media Limited as a person with significant control. The current UK
Parliament register connects Lord Lebedev's shareholding in Sovereignty Media
to its minority stake in the publisher. The route is therefore excluded under
the campaign's absolute Russian-operator rule. Sleep Advisor is identifiable,
current and contactable, but its healthy-sleep app guide exposes no direct
comparable app-domain links. It fails the citation-precedent gate. Evidence is
in [editorial-discovery-wave-67-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-67-2026-08-14.md). The register now
contains 295 routes: 3 P0, 75 P1, 216 P2 and 1 P3. No email, form, account,
attachment, payment, publication, backlink or Ahrefs result occurred.

### Editorial discovery wave 68 — 2026-08-14

No new P1 route passed every gate. TIME has a direct journaling-app-domain
precedent, but only a letters-to-the-editor route and a current raw HTTP 406.
iMore uses affiliate redirects to App Store pages. Healthy Capital District's
exact self-care apps PDF fails trusted TLS verification. Mindful owns the
leading comparable product promoted in its current guide and pairs its wider
collaborator route with mutual amplification. All four are P2.

Real Chrome also revalidated the previously contacted World of Lucid Dreaming
app index. The live page explicitly says app developers provide the detailed
rundowns, so the route is reclassified P2 and closed to follow-up under the
independent-editorial objective. The original transparent developer-walkthrough
email remains the only proved transmission. Evidence is in
[editorial-discovery-wave-68-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-68-2026-08-14.md). The register now
contains 299 routes: 3 P0, 74 P1, 221 P2 and 1 P3. No email, reply, form,
account, attachment, payment, collaboration, publication, backlink, traffic or
Ahrefs result occurred.

### Editorial discovery wave 69 and D14 authorization pack — 2026-08-14

The Irish Times is one new P1 route. Its live sleep article is HTTP 200,
self-canonical and indexable, and directly links `headspace.com` and `calm.com`
with empty `rel`. The publisher documents The Irish Times Trust, the board of
The Irish Times DAC, independent editor and managing-director reporting lines,
its Dublin address and the official `health@irishtimes.com` route. D14 offers
the dated Noctalia snapshot only as a transparent source for future coverage;
the 2022 article lowers expected response probability and is not framed as a
correction or inclusion request. D14 remains unsent pending exact authorization
and an immediate public and authenticated-mailbox stop gate.

SELF, Choosing Therapy, Washington University Psychiatry and the University of
Florida PAMI PDF are P2 respectively for sponsored affiliate redirects,
internal sponsored redirects, a stale resource with no compatible update route
and failed trusted TLS verification. Fresh checks of three representative
KapanLagi pages confirm their source lists still print Noctalia's deep URL as
plain text but expose no clickable `href`; the known cluster remains an unlinked
mention rather than a backlink result. Evidence is in
[editorial-discovery-wave-69-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-69-2026-08-14.md) and
`marketing/seo/backlink-authorization-pack-d14-2026-08-14.md`. The register now
contains 304 routes: 3 P0, 75 P1, 225 P2 and 1 P3. No email, reply, form,
account, attachment, payment, publication, backlink, traffic or Ahrefs result
occurred.

Weekly, record only verified public outcomes:

- live referring page URL;
- indexability and canonical;
- followed, nofollow, UGC or sponsored link treatment;
- linked Noctalia destination;
- topical relevance;
- referral sessions and conversions where measurable;
- first-seen and lost dates;
- Ahrefs DR and referring-domain count from the dashboard, monthly rather than daily.

Update `marketing/seo/backlink-results-2026-07-31.csv` only after a referring page is publicly verifiable. A sent message, accepted submission or account creation is not a live backlink.

Targets for the first 30 days after authorized execution:

- 5–8 new live referring domains;
- at least 2 topical editorial links;
- at least 2 deep links;
- zero paid, automated, reciprocal or manipulated links.

### Ahrefs quality reconciliation — 2026-08-14 04:09 CEST

The authenticated Noctalia project now displays DR `0`, 419 referring domains
(`+151` over 30 days), 4.6K organic traffic (`+3.1K`) and 974 organic keywords
(`+271`). The connected API has zero remaining units, while the real-Chrome UI
remains available; those are separate access states.

The first 50 all-domain rows sorted by DR contain 47 domains explicitly marked
`SPAM` by Ahrefs. The three unlabelled rows are already-known PeerPush,
LaunchLlama and Tham Hiem Mekong sources, respectively a product listing, a
directory ecosystem and a low-trust unrelated source. None is a newly acquired
independent thematic editorial domain. The `+151` raw index change is therefore
not attributed to outreach, and no public-results row is added. Full evidence
is in [backlink-measurement-check-2026-08-14-0409.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/backlink-measurement-check-2026-08-14-0409.md).

### Editorial discovery wave 71 and D15–D16 pack — 2026-08-14

Service95 and Happiful are two new P1 routes. Their live editorial articles
directly link several comparable app domains, while current legal pages identify
accountable UK operators and current official editorial addresses. D15 and D16
offer the dated Noctalia snapshot only as a disclosed source for possible future
coverage; neither asks for inclusion, a link, ranking, anchor or `dofollow`.
Both routes are older precedents, so they remain secondary candidates and are
unsent pending separate exact authorization plus an immediate public and
authenticated-mailbox stop gate.

Poosh, Glamour, World Sleep Day, Psychology Today, Dream and Meaning and
BetterSleep are P2 for commercial-only routing, founder-sourced `nofollow`
coverage, participant-supplied content, an unlinked affiliated mention,
brand-safety mismatch and product-owned competitor content respectively.
Evidence is in [editorial-discovery-wave-71-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-71-2026-08-14.md) and
`marketing/seo/backlink-authorization-pack-d15-d16-2026-08-14.md`. The register
now contains 312 routes: 3 P0, 77 P1, 231 P2 and 1 P3. No email, form, account,
attachment, payment, publication, backlink, traffic result or Ahrefs DR
movement occurred.

### Next authorization lot — 2026-08-14

The prepared backlog is narrowed to two independently authorizable routes:
D15 Service95 for exact dream-app topical fit and D12 Woman & Home for its
current named health editor and August 2025 guide update. Both target the
feature-snapshot deep link. D16 Happiful, D13 Women's Health, D14 The Irish
Times Health and the longer-cycle D11 fit queries remain deferred.

Fresh public checks returned HTTP 200 for both referring pages and the Noctalia
destination. The local outreach and results logs contain no exact D15 or D12
event; this does not replace the authenticated-mailbox stop gate required after
route-specific authorization and immediately before sending. Neither note was
sent, and no downstream backlink or metric result is claimed. The ranking,
limitations and exact separate authorization statements are recorded in
`marketing/seo/backlink-next-authorization-lot-2026-08-14.md`.

### Editorial discovery wave 72 — 2026-08-14

The outreach log now reflects the already-verified Atlas Workspace and ILTY
first-follow-up transmissions at 02:35 and 02:36 CEST on 2026-08-13. Fresh
public checks found both comparison pages HTTP 200, self-canonical and
`index, follow`, with no Noctalia mention. The current real-Chrome Zimbra page
was logged out, so reply, bounce and opt-out state is indeterminate; no
credential was entered and no second follow-up was sent.

Yahoo Health remains P2 despite a newly verified official author address: its
main comparable-product actions use Yahoo affiliate redirects and the direct
Slumber link is `nofollow`. Technical Ustad remains a P2 rejection because its
dream-app guide is store-heavy, its only direct product-domain reference is an
incidental Day One pricing link, and no legal operator or jurisdiction is
published; its contact page also refuses collaborations. Evidence is in
[editorial-discovery-wave-72-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-72-2026-08-14.md). The register remains
at 312 routes: 3 P0, 77 P1, 231 P2 and 1 P3. No external action or
backlink/metric result occurred.

### Editorial discovery wave 73 — 2026-08-14

A passive ten-page check found no new clickable Noctalia backlink. Eight exact
pages returned HTTP 200 with zero genuine Noctalia editorial anchor. KapanLagi
still prints Noctalia's water-dream deep URL as source text but exposes no
clickable link; Sleep.com returned HTTP 403 and is therefore indeterminate.
Android Police's two apparent matches were only the serialized request
user-agent, not article content.

Genevieve Camp, Tripsitter and Foreword Reviews are three P2 exclusions.
Genevieve Camp was downgraded from P1 after stricter brand-safety revalidation;
it has a strong first-hand topical review, direct Elsewhere deep
links and an accountable Florida LLC, but its astrology, karma, spiritual-guide,
precognitive-dream and trauma-coaching positioning conflicts with Noctalia's
brand boundary. Tripsitter has no direct app-domain precedent and a
psychedelic/dangerous-substance context. Foreword Reviews currently returns 403
with `noindex,nofollow`, while its Elsewhere mention is supplied by the
interview subject. Evidence is in
[editorial-discovery-wave-73-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-73-2026-08-14.md). The register now
contains 314 routes: 3 P0, 76 P1, 234 P2 and 1 P3. No external action or
backlink/metric result occurred.

### Editorial discovery wave 74 — 2026-08-14

Mattress Clarity, Maeve Magazine and mindbodygreen are three new P2 exclusions.
Mattress Clarity has an accountable United States operator and a named news-tip
route, but its current sleep-app guide links no comparable developer domain.
Maeve's indexable guide exposes zero external links while all four advertised
institutional pages return HTTP 404. mindbodygreen has accountable editorial
standards and a submissions route, but its dream-journal guide names no app and
links no comparable product domain.

None displaces the prepared D15 Service95 and D12 Woman & Home authorization
pair. The register now contains 317 routes: 3 P0, 76 P1, 237 P2 and 1 P3.
No external action or backlink/metric result occurred. Evidence is in
[editorial-discovery-wave-74-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-74-2026-08-14.md).

### Editorial discovery wave 75 — 2026-08-14

Authenticated real-Chrome Zimbra checks found the Atlas Workspace and ILTY
threads unchanged: each contains exactly two outgoing messages and no incoming
reply, bounce, opt-out or warning. Their public pages remain HTTP 200 with no
Noctalia mention, so both stay `followup_1_sent_waiting` and passive-only.

Exact mailbox searches for the prepared D15 Service95 and D12 Woman & Home
recipients each returned `Aucun résultat`. This is dedupe evidence only, not
authorization or the full immediate stop gate; both notes remain unsent.

Poligrafi and the Sleep and Dream Database are two new P2 exclusions. The
peer-reviewed Poligrafi article mentions `Elsewhere.to` only as plain text and
has no clickable product-domain URI. The database homepage directly links
Elsewhere, but explicitly identifies it as a partner and creative collaborator
whose team manages the database, so the link is affiliated rather than
independent editorial precedent. The register now contains 319 routes: 3 P0,
76 P1, 239 P2 and 1 P3. No external action or backlink/metric result occurred.
Evidence is in [editorial-discovery-wave-75-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-75-2026-08-14.md).

### Editorial discovery wave 76 — 2026-08-14

Men’s Health is one new P1 low-probability hold. Its indexable sleep-app article
has a direct followed-looking SleepScore domain citation, while the current
publisher pages identify Hearst Magazines, named editors, reporting standards
and editorial independence. Isadora Baum's official site publishes a
professional mailbox, but the article was last updated in 2019 and the author's
HTTPS endpoint currently fails certificate validation. Keep the route behind
D15 Service95 and D12 Woman & Home; it is neither authorized nor sent.

Techinch, Macworld and Coach are three new P2 exclusions. Techinch's exact page
links no journaling-app domain and the underlying Wirecutter product links are
sponsored redirects. Macworld uses a nofollow affiliate redirect on an
anonymous 2016 page. Coach's 2018 product links are sponsored, nofollow or store
links. The register now contains 323 routes: 3 P0, 77 P1, 242 P2 and 1 P3. No
external action or backlink/metric result occurred. Evidence is in
[editorial-discovery-wave-76-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-76-2026-08-14.md).

### Editorial discovery wave 77 — 2026-08-14

Fresh authenticated real-Chrome Zimbra checks found the Atlas Workspace and
ILTY threads unchanged: each contains exactly two outgoing messages and no
incoming reply, bounce, opt-out or warning. Their public comparison pages remain
HTTP 200, self-canonical and indexable with zero Noctalia mentions. Both routes
stay `followup_1_sent_waiting` and passive-only; no second automatic follow-up
is allowed.

The University of Utah medical-student wellness resource is one new P1
low-probability hold. Its canonical indexable page directly links Sleep Cycle
and Relax Melodies developer domains without `nofollow`, and the public
university identifies the responsible wellness program and manager. The page is
undated, uses several legacy HTTP product URLs and cannot frame Noctalia as a
sleep treatment or efficacy tool, so the route remains behind D15 Service95 and
D12 Woman & Home and is neither authorized nor sent.

SleepingOnTheEdge, SleepWiseReviews and App Store Tracker are three P2
exclusions. The first exposes no direct app-domain link and lacks a responsible
operator identity. SleepWise exposes only Amazon affiliate destinations and no
verifiable legal identity or jurisdiction. App Store Tracker uses only
`apps.apple.com` product actions and identifies its builders and jurisdiction
too imprecisely. The register now contains 327 routes: 3 P0, 78 P1, 245 P2 and
1 P3. No external action or backlink/metric result occurred. Evidence is in
[editorial-discovery-wave-77-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-77-2026-08-14.md).

### Editorial discovery wave 78 — 2026-08-14

A read-only competitor-backlink pass adds two P1 holds. IMAGE.ie publishes a
current named-author dream article that is self-canonical and indexable and
deep-links Elsewhere's `Food & Eating` atlas without `nofollow`. IMAGE
Publications Limited, its Irish address, editorial mailbox and pitch policy are
public. The link was supplied through an interview with an Elsewhere
collaborator, so it proves editorial acceptance of a source-supplied deep link
rather than an independent product review.

Timing's current named-author Mac journaling comparison is self-canonical and
indexable and links Rosebud plus multiple comparable product domains without
`nofollow`. Timing Software GmbH publishes accountable German operator details
and an official contact route. Noctalia is Android-only and is not eligible for
the current Mac list, so the route is held only for a future cross-platform or
Android source contribution.

Fresh authenticated Ahrefs UI evidence also lists the exact Wirecutter review
as a live Rosebud referrer, but the current public page remains unavailable
under the browser-safety gate. Secondary index evidence does not clear its
canonical, indexability, rendered rel or contact-policy requirements, so it
remains P2. The Ahrefs API connector had zero units and no fresh Noctalia DR
measure was taken.

Neither new P1 displaces D15 Service95 or D12 Woman & Home. The register now
contains 329 routes: 3 P0, 80 P1, 245 P2 and 1 P3. No external action or
backlink/metric result occurred. Evidence is in
[editorial-discovery-wave-78-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-78-2026-08-14.md).

### Editorial discovery wave 79 — 2026-08-14

Fresh public checks found Atlas Workspace and ILTY HTTP 200, self-canonical,
indexable and still without a Noctalia mention. Real Chrome reached the OVH
login page with the mailbox identity prefilled but without an authenticated
session; mailbox reply, bounce and opt-out state is therefore indeterminate.
No credential was entered and no second follow-up was sent.

Authenticated Ahrefs Site Explorer showed DR 0.1, 480 backlinks, 425 referring
domains, 4.7K estimated organic traffic and 977 organic keywords at 07:59 CEST.
The earlier 04:09 reading showed DR 0, while 2026-08-10 and 2026-08-13 had
already shown 0.1. Treat this as an oscillating return to the earlier level, not
a durable or causal gain; the visible profile remains dominated by spam and no
new quality editorial domain was verified.

Casey Douglass and ProWritingAid are two new P1 holds. Casey's independent
hands-on Rosebud review directly links the product and privacy deep page without
`nofollow`, and his public review policy plus Norfolk identity support a real
review route. Its age, low authority, general-AI rather than dream focus and
broader horror/adult context keep it behind D15 and D12. ProWritingAid's current
twelve-app guide links comparable developer domains without `nofollow`, while
Orpheus Technology Ltd is accountable under England and Wales law; its team
byline and general-support-only contact route also keep it behind D15 and D12.

BURO Serbia is excluded at P2 because BURO's own history identifies the global
brand as founded in Russia, the local Serbian legal operator is not separately
identified and the Oniri precedent is founder-supplied. Sleepgram is rejected
at P2 because its Oniri deep links are works-cited sources on ecommerce content,
with no named legal operator or editorial route. The register now contains 333
routes: 3 P0, 82 P1, 247 P2 and 1 P3. No form, email, account, payment,
publication, new quality backlink, referral session or causal DR gain occurred.
Evidence is in [editorial-discovery-wave-79-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-79-2026-08-14.md).

### Editorial discovery wave 80 — 2026-08-14

Fresh public checks found Atlas Workspace and ILTY HTTP 200, self-canonical,
indexable and still without a Noctalia mention. Mailbox state was unavailable,
so reply, bounce and opt-out status remains indeterminate; neither route may
receive a second automatic follow-up.

A separate Digital Trends first-person staff article independently links Day
One's developer domain without `nofollow`, strengthening the publisher-level
precedent. Digital Trends is not a new route: it was already contacted once on
2026-08-03. Its first follow-up remains separately gated and unauthorized.

The University of Würzburg is one new P1 academic long-horizon hold. Its public
open-access smart-journaling study had participants use Day One, directly cites
the developer domain and identifies a corresponding author who remains at the
German institute with an active digital-memory research focus. The existing
paper cannot be amended, the Noctalia snapshot is descriptive rather than
empirical and a future scholarly citation falls outside the 30-day horizon.
Keep the route behind D15 Service95 and D12 Woman & Home.

The register now contains 334 routes: 3 P0, 83 P1, 247 P2 and 1 P3. No email,
form, account, payment, publication, public-results row, quality backlink or
metric claim occurred. Evidence is in
[editorial-discovery-wave-80-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-80-2026-08-14.md).

### Editorial discovery wave 81 — 2026-08-14

BEING Mental Health Consumers is one new P1 institutional migration hold. Its
public *Introduction to Journaling* learner resource directly links Daylio,
Day One, Journey and Balance product domains, while the current official
contact page publishes a dedicated e-learning address. BEING is an accountable
Australian company limited by guarantee and regulated charity, independently
identified by NSW Government sources.

The route is not ready for outreach: the e-learning platform is migrating, the
resource dates from 2023 and its scope is broad journaling rather than dreams.
Any future note may offer only the non-clinical Android voice-journaling deep
page, with ownership disclosure and no request for inclusion or a link. Keep it
behind D15 Service95 and D12 Woman & Home.

Sleep Foundation's current Pitch Us page now exposes a public email and invites
subject-matter experts and unique-data ideas, but its dream-journal page has no
comparable product citation and its app-guide links are sponsored, nofollow or
affiliate redirects. The route remains rejected; the registry evidence was
updated instead of treating contact availability as editorial fit.

The register now contains 335 routes: 3 P0, 84 P1, 247 P2 and 1 P3. No email,
form, account, payment, publication, public-results row, quality backlink or
metric claim occurred. Evidence is in
[editorial-discovery-wave-81-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-81-2026-08-14.md).

### Editorial discovery wave 82 — 2026-08-14

AFC / Actors Fund of Canada is one new P1 institutional refresh hold. Its
HTTP-200, self-canonical, index-follow journaling resource directly links Day
One, Journey, Grid Diary and Daylio product domains without `nofollow`. AFC
publishes accountable Canadian operator, staff, address and charity evidence,
which Government of Canada and CanadaHelps sources independently corroborate.

The route is not ready for outreach: the resource dates from 2022 and covers
broad journaling rather than dreams. Any future note may offer only the Android
voice-dream-journal deep page as an optional example, disclose ownership and
avoid any inclusion, link, anchor, treatment or favorable-outcome request. Keep
it behind D15 Service95 and D12 Woman & Home.

XCN News, CBTIweb and Bustle are recorded at P2. XCN lacks an accountable
operator and discloses sponsorship; CBTIweb is a clinical provider-training
resource with a support-only route; Bustle's named review links only to the
Apple App Store rather than a comparable product domain.

The fresh public verifier remains 6 followed, 5 reconciled nofollow and 3
non-indexable citations. The register now contains 339 routes: 3 P0, 85 P1,
250 P2 and 1 P3. No email, form, account, payment, publication, public-results
row, quality backlink or metric claim occurred. Evidence is in
[editorial-discovery-wave-82-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-82-2026-08-14.md).

### Editorial discovery wave 83 — 2026-08-14

KSQD / The Dream Journal is revalidated as the strongest next dream-specific
route. Its HTTP-200 self-canonical DreamWell founder episode directly links the
product domain without `nofollow`; the show remains current through August 2026
and publishes Katherine Bell's official address. KSQD identifies accountable
California nonprofit operator Natural Bridges Media, independently corroborated
by the FCC.

D17 now contains one bounded founder-contribution note about Android dream
capture, privacy and the limits of automated interpretation. It discloses
Noctalia's ownership and inclusion in the transparent snapshot and requests no
link, coverage, inclusion, anchor, dofollow, placement, ranking or guarantee.
It is prepared but not authorized or sent; the exact route-specific phrase and
immediate mailbox stop gate remain mandatory.

QAwerk, Worldmetrics, Brent Council and Podfeet are recorded at P2 for,
respectively, nofollow plus a commercial service funnel; paid placements,
sponsored nofollow links and operator gaps; sensitive SEND/minors scope and a
provider directory precedent; and a stale Apple-platform mismatch plus current
HTTP 403.

The register now contains 343 routes: 3 P0, 85 P1, 254 P2 and 1 P3. D17 is the
strongest next thematic authorization choice; D15 and D12 remain separate
prepared choices. No email, form, account, payment, publication, public-results
row, quality backlink or metric claim occurred. Evidence is in
[editorial-discovery-wave-83-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-83-2026-08-14.md).

### Editorial discovery wave 84 — 2026-08-14

LEGE ARTIS is one new P1 academic dream-research hold. Its current journal and
contact pages identify the peer-reviewed publication of the University of SS
Cyril and Methodius in Trnava, Slovakia. Its 2022 paper directly cites
`dreamjournal.net`, concerns dream reports and names two V.N. Karazin Kharkiv
National University authors in Ukraine. This passes the accountable,
non-Russian and direct-product-domain precedent gates.

The route is not ready for outreach. The article was received in 2021 and
reviewed in 2022; it is closed and must never be asked to add or amend a
citation. The Noctalia snapshot is a descriptive, product-compiled taxonomy,
not an empirical research corpus. A future note could only offer the dated CSV
as optional background for independent future research, with ownership and
inclusion disclosed and no request for a citation, link or conclusion. Keep it
behind D17, D15 and D12.

The CU Boulder personal-dream-informatics paper and Slapenisgoed sleep-app guide
are recorded at P2. The former names comparable apps but cites Dreamboard only
as an Apple App Store item. The latter sends product recommendations to stores;
its inspected vendor-domain link is supporting technical documentation rather
than a product recommendation, and the page dates from 2019.

The register now contains 346 routes: 3 P0, 86 P1, 256 P2 and 1 P3. No email,
form, account, credential, payment, publication, public-results row, quality
backlink or metric claim occurred. The passive Atlas/ILTY mailbox stop-check
could not be completed because the official OVH webmail was at its login screen;
no credential was entered and no mailbox action occurred. Evidence is in
[editorial-discovery-wave-84-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-84-2026-08-14.md).

### Editorial discovery wave 85 — 2026-08-14

Brown University's 2017 sleep-tracker comparison, MacStories' Yume app debut,
Codega's DreamWell founder episode and PsychSIGN's 2017 trainee-wellness manual
are recorded at P2. Brown has direct Fitbit and Microsoft product-domain
precedents but is a stale sleep-tracker experiment. MacStories is independent
and dream-specific, but its route is iPhone-only and its public teaser exposes
no verifiable product link. Codega directly links DreamWell, but its ET, NHI,
alien-contact and paranormal framing conflicts with Noctalia. PsychSIGN prints
`sleepcycle.com`, but the resource is an old sensitive clinical/professional
manual for physician trainees.

Fresh public checks found Atlas Workspace and ILTY HTTP 200, self-canonical,
index-follow and without a Noctalia mention. This is not a mailbox or delivery
check; OVH remains at login and no credential was entered. Ahrefs competitor
discovery returned zero API units remaining before yielding backlink data, so
no fresh DR or authority claim is possible.

The register now contains 350 routes: 3 P0, 86 P1, 260 P2 and 1 P3. D17 remains
the strongest next thematic authorization choice; D15 and D12 remain separate.
None is authorized or sent. No external action or public-results row occurred.
Evidence is in
[editorial-discovery-wave-85-2026-08-14.md](https://github.com/thannous/dreamer/blob/c205c31895af07b7c54193fc426b0090d6ba2502/marketing/seo/editorial-discovery-wave-85-2026-08-14.md).
