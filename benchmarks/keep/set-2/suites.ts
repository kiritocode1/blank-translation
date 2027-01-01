import { keep, type Suite } from '../../src/case.ts';

/**
 * Held-out set 2 for the rule that guesses which words must reach the reader unchanged.
 * Written without reading the rule. No token or sentence below comes from the existing data.
 *
 * Checked against (tokens from benchmarks/suites/*.ts and benchmarks/keep/set-1/suites.ts):
 *
 * Brands, products and plans: Acme, Acme Logistics GmbH, Acme GmbH, Apple Pay, Google Pay, Apple,
 *   Google, Notion, Slack, Linear, Business, Stripe, GitHub, Pro, iOS, Android, Mac, iCloud Drive,
 *   iCloud, Dropbox, WhatsApp, Basecamp, Zoom, Discord, Loom, Lantern, Team, tallyhq, quillcast,
 *   orbitly, fernway, pallet, lumora, Electronics, Free, Paid, Monthly, Annual
 * Commands and keys: npm install, npm, CLI, Ctrl+K, Strg+K, git push origin main, git,
 *   pip install tallyhq, pip, docker compose up, docker, brew upgrade quillcast, brew, F2, ⌘⇧D
 * Files, paths and extensions: report_2026.pdf, .pdf, ledger_q3.xlsx, .xlsx,
 *   ~/.config/orbitly/settings.json, .json, .png, .jpg, .webp
 * Domains, URLs and emails: docs.acme.dev, status.fernway.io, help.pallet.so/guides/migrate,
 *   localhost:5173, localhost, billing@acme.example, finance@acme.example, receipts@lumora.shop
 * Keys, variables and codes: sk_live_, AKIA, DATABASE_URL, PUBLIC_MAP_TOKEN, ERR_TIMEOUT, DELETE,
 *   SPRING25, 7f3c9e1, 482913, A-48213, HRB 123456 B, DE123456789, DE89 3704 0044 0532 0130 00,
 *   +49 30 1234567, 10117, Friedrichstraße 123, 2.4.1, v3.12.0, API, IBAN, PDF
 * Hashtags, handles and slash commands: #DeskTour, @quillcast_help, /remind
 * Quoted phrases: "wireless headphones", "blue ceramic mug", "Net 30", "full force and effect"
 * Places: Berlin, Berlin-Charlottenburg, Local Court of Berlin-Charlottenburg, Germany,
 *   Federal Republic of Germany, Dubai, Lisbon, Toronto, Brazil, Mexico, Chile, Africa,
 *   South America, California, Canada, Europe, Frankfurt, Rotterdam, Netherlands, Middle East,
 *   North Africa, EU, UN
 * Dates and holidays: June, 14 June, March, January, Monday, Friday, Sunday, Thursday, Christmas,
 *   New Year, Lunar New Year, Diwali
 * People, titles and languages: Patel, Okafor, Dr., Mr., Mrs., Arabic, Head of Product,
 *   Account Owner, Customer Support Team
 * Legal and policy names: Terms of Service, Privacy Policy, Terms of Use, Terms, Agreement,
 *   Cookie Policy, Data Processing Addendum, Privacy Notice, Privacy Notice for California Residents,
 *   Accessibility Statement, Refund Policy, GDPR, Article 6(1)(b), Article 7(3), VAT, GST, HST, ID,
 *   Sales Tax
 * UI labels: Settings, Billing, Dashboard, Account, Notifications, Help Center, Community, Open,
 *   Book, Order, Draft, Close, Charge, Save, Note
 */

/** Texts where a token must arrive unchanged in every language. */
const held2Keep: Suite = {
  name: 'held2-keep',
  title: 'Held out 2: tokens that must stay unchanged',
  cases: [
    {
      id: 'make-test',
      source: 'Before you open a pull request, run make test and fix any failures.',
      why: 'A command made of two ordinary English words, with nothing but meaning to mark it.',
      checks: [keep('make test')],
    },
    {
      id: 'cargo-release',
      source: 'Build the binary with cargo build --release, then copy it to the server.',
      why: 'A command with a double-dash flag, followed by a comma that ends it.',
      checks: [keep('cargo build --release')],
    },
    {
      id: 'kubectl-namespace',
      source: 'To see which pods keep crashing, run kubectl get pods -n staging.',
      why: 'A long command whose last word "staging" is English and is followed by a full stop.',
      checks: [keep('kubectl get pods -n staging')],
    },
    {
      id: 'terraform-start',
      source: 'terraform plan shows what will change before anything is applied.',
      why: 'A command at the very start, lowercase, whose second word is the English noun "plan".',
      checks: [keep('terraform plan')],
    },
    {
      id: 'yarn-after-colon',
      source: 'Start the local server: yarn dev',
      why: 'A command after a colon at the end of the text, made of an English noun and a short word.',
      checks: [keep('yarn dev')],
    },
    {
      id: 'shift-enter',
      source: 'Press Shift+Enter to add a new line without sending the message.',
      why: 'A shortcut of two key names that are also English words.',
      checks: [keep('Shift+Enter')],
    },
    {
      id: 'esc-key',
      source: 'Press Esc to leave full screen.',
      why: 'A three-letter key name that looks like an abbreviation.',
      checks: [keep('Esc')],
    },
    {
      id: 'f11-key',
      source: 'Full screen is also available with F11 on most keyboards.',
      why: 'A function key name in the middle of a sentence, which looks like a code.',
      checks: [keep('F11')],
    },
    {
      id: 'csv-export',
      source: 'Download members_export_2026-11.csv to see every invited user.',
      why: 'A file name with underscores, a date and an extension, containing English words.',
      checks: [keep('members_export_2026-11.csv')],
    },
    {
      id: 'yaml-path',
      source: 'Add your build steps to .ci/pipeline.yaml in the repository root.',
      why: 'A relative path that starts with a dot and contains the English word "pipeline".',
      checks: [keep('.ci/pipeline.yaml')],
    },
    {
      id: 'windows-path',
      source: 'Logs are saved to C:\\ProgramData\\Tidewell\\logs on Windows.',
      why: 'A Windows path with backslashes whose last part is the English word "logs", next to an OS name.',
      checks: [keep('C:\\ProgramData\\Tidewell\\logs'), keep('Windows')],
    },
    {
      id: 'upload-extensions',
      source: 'Drop .heic or .svg files here, up to 20 MB each.',
      why: 'Two bare extensions joined by "or", next to a unit that is translated.',
      checks: [keep('.heic'), keep('.svg')],
    },
    {
      id: 'invite-link',
      source: 'Share this link with your team: join.brightkiln.com/t/8KQ2',
      why: 'A URL without https after a colon, whose host starts with the English verb "join".',
      checks: [keep('join.brightkiln.com/t/8KQ2')],
    },
    {
      id: 'domain-start',
      source: 'mossgrid.app is our only official website, so ignore emails from other addresses.',
      why: 'A lowercase domain at the start of the text, with no www or path.',
      checks: [keep('mossgrid.app')],
    },
    {
      id: 'privacy-email',
      source:
        'To delete your data, write to privacy@kelpworks.io from the address on your account.',
      why: 'An email address whose local part is the English word "privacy".',
      checks: [keep('privacy@kelpworks.io')],
    },
    {
      id: 'test-key-prefix',
      source: 'Test keys begin with rk_test_ and never move real money.',
      why: 'A key prefix that ends in an underscore and contains the word "test" from the sentence.',
      checks: [keep('rk_test_')],
    },
    {
      id: 'smtp-env',
      source: 'Set SMTP_PASSWORD in your environment, then restart the worker.',
      why: 'An environment variable that joins an acronym and an English word.',
      checks: [keep('SMTP_PASSWORD')],
    },
    {
      id: 'config-key',
      source:
        'The job failed three times. Raise max_retries in the config file to keep trying longer.',
      why: 'A lowercase config key made of English words joined by an underscore.',
      checks: [keep('max_retries')],
    },
    {
      id: 'request-header',
      source:
        'Every response includes an X-Request-Id header, so send it to support with your question.',
      why: 'An HTTP header name in hyphenated title case that reads like English words.',
      checks: [keep('X-Request-Id')],
    },
    {
      id: 'http-status',
      source: 'Too many requests (HTTP 429). Wait a minute before you try again.',
      why: 'A status code in parentheses, where the digits alone could be reformatted.',
      checks: [keep('HTTP 429')],
    },
    {
      id: 'quota-error',
      source: 'Sync failed: E_QUOTA_EXCEEDED',
      why: 'An error code after a colon at the end of a short label.',
      checks: [keep('E_QUOTA_EXCEEDED')],
    },
    {
      id: 'hex-error',
      source: 'Install failed with error 0x80070643. Restart your computer and try again.',
      why: 'A hexadecimal error code that a model may treat as a large number.',
      checks: [keep('0x80070643')],
    },
    {
      id: 'release-candidate',
      source: 'You are testing 5.0.0-rc.2, which may still have bugs.',
      why: 'A prerelease version with a hyphen and a second dotted part.',
      checks: [keep('5.0.0-rc.2')],
    },
    {
      id: 'deploy-hash',
      source: 'Deployed by Priya from commit e4b21d9 three minutes ago.',
      why: 'A short hash beside a person name, which is transliterated rather than kept.',
      checks: [keep('e4b21d9')],
    },
    {
      id: 'promo-code',
      source: 'Enter MAPLE40 in the promo field to take 40% off your first box.',
      why: 'A code that joins an English word and digits that repeat the discount.',
      checks: [keep('MAPLE40')],
    },
    {
      id: 'ticket-id',
      source: 'Your request was logged as OPS-1182. We will update you by email.',
      why: 'A ticket id with an uppercase prefix and a hyphen, followed by a full stop.',
      checks: [keep('OPS-1182')],
    },
    {
      id: 'contest-hashtag',
      source: 'Post your best shot with #GoldenHourChallenge to enter the contest.',
      why: 'A hashtag of three English words in camel case.',
      checks: [keep('#GoldenHourChallenge')],
    },
    {
      id: 'ops-handle',
      source: '@harborline_ops posts every incident within five minutes.',
      why: 'A handle at the start of the text, made of English words and an underscore.',
      checks: [keep('@harborline_ops')],
    },
    {
      id: 'poll-command',
      source: 'Use /poll to ask the channel a quick question.',
      why: 'A slash command that is an ordinary English noun.',
      checks: [keep('/poll')],
    },
    {
      id: 'quoted-single-word',
      source: 'No files match "invoice". Try another word.',
      why: 'A one-word search the user typed, a common business word a model will want to translate.',
      checks: [keep('invoice')],
    },
    {
      id: 'quoted-saved-search',
      source:
        'We saved your search "two bedroom flat near the river with parking" and will email you new matches.',
      why: 'A long quoted search the user typed, which reads as a normal English phrase.',
      checks: [keep('two bedroom flat near the river with parking')],
    },
    {
      id: 'quoted-note-weekday',
      source: 'Your reminder "call the landlord on Tuesday" is due today.',
      why: 'A note the user typed that contains a weekday, which would be translated outside the quotes.',
      checks: [keep('call the landlord on Tuesday')],
    },
    {
      id: 'harbor-start',
      source: 'Harbor syncs your calendar every fifteen minutes.',
      why: 'A product named with an English noun, at the start where every word is capitalised.',
      checks: [keep('Harbor')],
    },
    {
      id: 'beacon-mid',
      source: 'Connect Beacon to get a message whenever a payment fails.',
      why: 'A product named with an English noun, after a verb in the middle of a sentence.',
      checks: [keep('Beacon')],
    },
    {
      id: 'scale-plan',
      source: 'The Scale plan adds single sign-on and audit logs.',
      why: 'A plan name that is also an English noun and verb; only the capital marks it.',
      checks: [keep('Scale')],
    },
    {
      id: 'odd-capitals',
      source: 'Export straight to eFolio or PaperTRAIL from the share menu.',
      why: 'Two invented brands with unusual capitals, one of them containing the English word "paper".',
      checks: [keep('eFolio'), keep('PaperTRAIL')],
    },
    {
      id: 'fedex-tracking',
      source: 'Track your parcel on the FedEx site with the number in your receipt.',
      why: 'A brand with a capital in the middle, inside an instruction about a generic parcel.',
      checks: [keep('FedEx')],
    },
    {
      id: 'macos-requirement',
      source: 'Requires macOS 14 or later.',
      why: 'An OS name that starts lowercase and has a capital ending, before a version number.',
      checks: [keep('macOS')],
    },
    {
      id: 'contact-imports',
      source: 'Import contacts from Mailchimp, HubSpot or Outlook.',
      why: 'Three brands in a list at the end, one of them the English word "outlook".',
      checks: [keep('Mailchimp'), keep('HubSpot'), keep('Outlook')],
    },
  ],
};

/** Texts whose capitalised, quoted or special-looking words a translator should translate. */
const held2Translate: Suite = {
  name: 'held2-translate',
  title: 'Held out 2: special-looking words that should be translated',
  cases: [
    {
      id: 'pickup-cities',
      source: 'Pickup points are now available in Osaka, Seville and Nairobi.',
      why: 'Three cities in a list at the end, each with its own spelling in other scripts.',
      checks: [],
    },
    {
      id: 'swiss-francs',
      source: 'Swiss customers pay in francs at checkout.',
      why: 'A nationality adjective at the start, where its capital proves nothing.',
      checks: [],
    },
    {
      id: 'scandinavia',
      source: 'Next-day delivery now covers most of Scandinavia.',
      why: 'A region name at the end of the sentence.',
      checks: [],
    },
    {
      id: 'africa-countries',
      source: 'We now ship to Egypt, Kenya, Morocco and Ghana.',
      why: 'Four countries in a list, each with a local name.',
      checks: [],
    },
    {
      id: 'polish-speakers',
      source: 'Polish speakers can switch the app language in Preferences.',
      why: 'A language name that is also an English verb, and a capitalised screen name.',
      checks: [],
    },
    {
      id: 'quebec-french',
      source: 'Customers in Quebec are served in French by default.',
      why: 'A province name and a language name, both capitalised in English only.',
      checks: [],
    },
    {
      id: 'southeast-asia-hours',
      source: 'Support hours for Southeast Asia: 8 a.m. to 6 p.m. local time.',
      why: 'A two-word region before a colon, followed by times written with English abbreviations.',
      checks: [],
    },
    {
      id: 'april-deadline',
      source: 'Applications close on 30 April.',
      why: 'A month after a day number at the end of the text.',
      checks: [],
    },
    {
      id: 'may-payouts',
      source: 'May payouts arrive in the first week of July.',
      why: 'A month that is also an English modal verb, at the start of the text.',
      checks: [],
    },
    {
      id: 'maintenance-window',
      source: 'Maintenance runs every Tuesday night and finishes by Wednesday morning.',
      why: 'Two weekdays in the middle of a sentence.',
      checks: [],
    },
    {
      id: 'saturday-delivery',
      source: 'Delivery on Saturday costs extra.',
      why: 'A weekday that is capitalised in English but not in most target languages.',
      checks: [],
    },
    {
      id: 'ramadan-replies',
      source: 'During Ramadan our support team replies after sunset.',
      why: 'A holiday name with a fixed form in Arabic and transliterations elsewhere.',
      checks: [],
    },
    {
      id: 'thanksgiving-shipping',
      source: 'Parcels sent in Thanksgiving week can take two extra days to arrive.',
      why: 'A US holiday that some languages translate and others transliterate.',
      checks: [],
    },
    {
      id: 'golden-week',
      source: 'Expect slower replies during Golden Week.',
      why: 'A holiday made of two ordinary English words in title case, which looks like a name.',
      checks: [],
    },
    {
      id: 'eid-greeting',
      source: 'Eid Mubarak to everyone celebrating this week!',
      why: 'A greeting borrowed from Arabic that each script writes in its own letters.',
      checks: [],
    },
    {
      id: 'acceptable-use',
      source: 'Accounts that break the Acceptable Use Policy may be suspended.',
      why: 'A three-word policy name in title case in the middle of a sentence.',
      checks: [],
    },
    {
      id: 'code-of-conduct',
      source: 'All speakers and attendees agree to follow our Code of Conduct.',
      why: 'A document name that contains the word "Code", which could pass for a technical token.',
      checks: [],
    },
    {
      id: 'do-not-sell',
      source: 'Do Not Sell or Share My Personal Information',
      why: 'A legal link label in title case with no sentence around it.',
      checks: [],
    },
    {
      id: 'cancellation-policy',
      source: 'Cancellation Policy: full refund up to 48 hours before check-in.',
      why: 'A policy name before a colon at the start of the text.',
      checks: [],
    },
    {
      id: 'imprint',
      source: 'Imprint and Legal Notice',
      why: 'A page title of capitalised legal words with no verb.',
      checks: [],
    },
    {
      id: 'menu-path',
      source: 'Go to Preferences › Security › Two-Step Login to add a backup phone.',
      why: 'A menu path of capitalised labels joined by arrows, which looks like a code path.',
      checks: [],
    },
    {
      id: 'edit-profile',
      source: 'Tap Edit Profile, then choose Change Photo.',
      why: 'Two capitalised button labels that must match the translated buttons.',
      checks: [],
    },
    {
      id: 'archive-trash',
      source: 'Moved to Archive. You can restore it from Trash within 30 days.',
      why: 'Two folder names that are ordinary nouns, one at the end of the first sentence.',
      checks: [],
    },
    {
      id: 'requests-inbox',
      source: 'Messages from unknown senders go to Requests instead of your Inbox.',
      why: 'Two capitalised folder names in one sentence, neither of them a brand.',
      checks: [],
    },
    {
      id: 'shipping-tiers',
      source: 'Choose Standard or Express shipping at checkout.',
      why: 'Two capitalised delivery tiers that describe speed, not names.',
      checks: [],
    },
    {
      id: 'student-family',
      source: 'Student and Family discounts are applied automatically.',
      why: 'Capitalised plan descriptions at the start of the text.',
      checks: [],
    },
    {
      id: 'premium-seats',
      source: 'Premium seats include extra legroom and priority boarding.',
      why: 'A tier word at the start that describes the seat class.',
      checks: [],
    },
    {
      id: 'pin-atm',
      source: 'Forgot your PIN? You can reset it at any ATM.',
      why: 'Two acronyms that many languages replace with their own words or abbreviations.',
      checks: [],
    },
    {
      id: 'uk-us-tax',
      source: 'Prices shown include tax for the UK but not for the U.S.',
      why: 'Two country abbreviations, one with dots that also ends the sentence.',
      checks: [],
    },
    {
      id: 'faq-link',
      source: 'Still stuck? Read the FAQ or call us.',
      why: 'An acronym that Japanese, Russian and Korean replace with a local phrase.',
      checks: [],
    },
    {
      id: 'webinar-cet',
      source: 'The webinar starts at 3 p.m. CET.',
      why: 'A time zone acronym that German writes as MEZ, after an English time abbreviation.',
      checks: [],
    },
    {
      id: 'cfo-refunds',
      source: 'Our Chief Financial Officer approves refunds above 500 euros.',
      why: 'A job title in title case that reads like a proper name.',
      checks: [],
    },
    {
      id: 'trust-safety',
      source: 'Reports of abuse go to the Trust and Safety team, who reply within a day.',
      why: 'A capitalised team name made of ordinary words.',
      checks: [],
    },
    {
      id: 'office-manager',
      source: 'Ask the Office Manager for a visitor badge at reception.',
      why: 'A capitalised job title in the middle of an instruction.',
      checks: [],
    },
    {
      id: 'eg-labels',
      source: 'Add a short label to each address, e.g. Home or Work.',
      why: 'An English abbreviation followed by capitalised example labels that are translated.',
      checks: [],
    },
    {
      id: 'company-suffix',
      source:
        'Enter the legal name with its suffix, such as Inc. or Ltd., as shown on your tax forms.',
      why: 'Two company-form abbreviations with dots, inside a sentence with a comma after one.',
      checks: [],
    },
    {
      id: 'decades',
      source: 'Browse posters from the 1970s and 1980s.',
      why: 'Decades written as digits plus "s", which most languages write differently.',
      checks: [],
    },
    {
      id: 'third-floor',
      source: 'Our studio is on the 3rd floor, next to the lift.',
      why: 'An ordinal with an English suffix that must change in every language.',
      checks: [],
    },
    {
      id: 'weight-distance',
      source: 'Parcels over 2 kg go by road (the nearest depot is 5 km away).',
      why: 'Two measurements, one inside parentheses, whose units are written in local script in some languages.',
      checks: [],
    },
    {
      id: 'article-title',
      source: 'Our founder wrote "Why Small Shops Win" for the spring issue.',
      why: 'A quoted article title in title case, which is translated like the rest of the sentence.',
      checks: [],
    },
    {
      id: 'customer-quote',
      source: '"The setup took ten minutes and it just worked," says a café owner in Porto.',
      why: 'A quoted customer statement at the start, which is speech and must be translated.',
      checks: [],
    },
    {
      id: 'nationality-menus',
      source: 'Japanese, Korean and Thai menus are available on request.',
      why: 'Three nationality adjectives in a list at the start of the text.',
      checks: [],
    },
  ],
};

export const SUITES: readonly Suite[] = [held2Keep, held2Translate];
