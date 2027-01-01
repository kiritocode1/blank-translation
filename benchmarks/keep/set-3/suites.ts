import { keep, type Suite } from '../../src/case.ts';

/**
 * Held-out set 3 for the rule that guesses which words must reach the reader unchanged.
 * Written without reading the rule. No token or sentence below comes from the existing data.
 *
 * Every token used below was searched for, case-insensitively, in benchmarks/suites/*.ts,
 * benchmarks/keep/set-1/suites.ts and benchmarks/keep/set-2/suites.ts. A match inside a longer
 * word, such as "Gold" inside "Golden", was accepted. Whole-word matches were replaced.
 *
 * Checked against (tokens already in those files):
 *
 * Brands, products and plans: Acme, Acme Logistics GmbH, Acme GmbH, Apple Pay, Google Pay, Apple,
 *   Google, Notion, Slack, Linear, Business, Stripe, GitHub, Pro, iOS, Android, Mac, iCloud Drive,
 *   iCloud, Dropbox, WhatsApp, Basecamp, Zoom, Discord, Loom, Lantern, Team, tallyhq, quillcast,
 *   orbitly, fernway, pallet, lumora, Electronics, Free, Paid, Monthly, Annual, Harbor, Beacon,
 *   Scale, eFolio, PaperTRAIL, FedEx, macOS, Mailchimp, HubSpot, Outlook, Windows, Tidewell,
 *   brightkiln, mossgrid, kelpworks, harborline, Standard, Express, Student, Family, Premium
 * Commands and keys: npm install, npm, CLI, Ctrl+K, Strg+K, git push origin main, git,
 *   pip install tallyhq, pip, docker compose up, docker, brew upgrade quillcast, brew, F2, ⌘⇧D,
 *   make test, cargo build --release, kubectl get pods -n staging, terraform plan, yarn dev,
 *   Shift+Enter, Esc, F11
 * Files, paths and extensions: report_2026.pdf, .pdf, ledger_q3.xlsx, .xlsx,
 *   ~/.config/orbitly/settings.json, .json, .png, .jpg, .webp, members_export_2026-11.csv, .csv,
 *   .ci/pipeline.yaml, .yaml, C:\ProgramData\Tidewell\logs, .heic, .svg
 * Domains, URLs and emails: docs.acme.dev, status.fernway.io, help.pallet.so/guides/migrate,
 *   localhost:5173, localhost, billing@acme.example, finance@acme.example, receipts@lumora.shop,
 *   join.brightkiln.com/t/8KQ2, mossgrid.app, privacy@kelpworks.io
 * Keys, variables and codes: sk_live_, AKIA, DATABASE_URL, PUBLIC_MAP_TOKEN, ERR_TIMEOUT, DELETE,
 *   SPRING25, 7f3c9e1, 482913, A-48213, HRB 123456 B, DE123456789, DE89 3704 0044 0532 0130 00,
 *   +49 30 1234567, 10117, Friedrichstraße 123, 2.4.1, v3.12.0, API, IBAN, PDF, rk_test_,
 *   SMTP_PASSWORD, max_retries, X-Request-Id, HTTP 429, E_QUOTA_EXCEEDED, 0x80070643, 5.0.0-rc.2,
 *   e4b21d9, MAPLE40, OPS-1182
 * Hashtags, handles and slash commands: #DeskTour, @quillcast_help, /remind, #GoldenHourChallenge,
 *   @harborline_ops, /poll
 * Quoted phrases: "wireless headphones", "blue ceramic mug", "Net 30", "full force and effect",
 *   "invoice", "two bedroom flat near the river with parking", "call the landlord on Tuesday",
 *   "Why Small Shops Win"
 * Places: Berlin, Berlin-Charlottenburg, Local Court of Berlin-Charlottenburg, Germany,
 *   Federal Republic of Germany, Dubai, Lisbon, Toronto, Brazil, Mexico, Chile, Africa,
 *   South America, California, Canada, Europe, Frankfurt, Rotterdam, Netherlands, Middle East,
 *   North Africa, EU, UN, Osaka, Seville, Nairobi, Scandinavia, Egypt, Kenya, Morocco, Ghana,
 *   Quebec, Southeast Asia, Porto
 * Dates and holidays: June, 14 June, March, January, April, 30 April, May, July, Monday, Tuesday,
 *   Wednesday, Thursday, Friday, Saturday, Sunday, Christmas, New Year, Lunar New Year, Diwali,
 *   Ramadan, Thanksgiving, Golden Week, Eid Mubarak, 03/04/2026
 * People, titles and languages: Patel, Okafor, Priya, Dr., Mr., Mrs., Arabic, Polish, French,
 *   Japanese, Korean, Thai, Hindi, Russian, German, Spanish, Swiss, Head of Product, Account Owner,
 *   Customer Support Team, Chief Financial Officer, Trust and Safety, Office Manager
 * Legal and policy names: Terms of Service, Privacy Policy, Terms of Use, Terms, Agreement,
 *   Cookie Policy, Data Processing Addendum, Privacy Notice, Privacy Notice for California Residents,
 *   Accessibility Statement, Refund Policy, Acceptable Use Policy, Code of Conduct,
 *   Do Not Sell or Share My Personal Information, Cancellation Policy, Imprint, Legal Notice, GDPR,
 *   Article 6(1)(b), Article 7(3), VAT, GST, HST, ID, Sales Tax
 * Abbreviations, units and amounts: PIN, ATM, UK, U.S., FAQ, CET, MEZ, e.g., Inc., Ltd., a.m.,
 *   p.m., 1970s, 1980s, 3rd, kg, km, MB, °C, $50, 19%, 15%, 1.5%, 40%, 500 euros
 * UI labels: Settings, Billing, Dashboard, Account, Notifications, Help Center, Community, Open,
 *   Book, Order, Draft, Close, Charge, Save, Note, Preferences, Security, Two-Step Login,
 *   Edit Profile, Change Photo, Archive, Trash, Requests, Inbox, Home, Work
 */

/** Texts where a token must arrive unchanged in every language. */
const held3Keep: Suite = {
  name: 'held3-keep',
  title: 'Held out 3: tokens that must stay unchanged',
  cases: [
    {
      id: 'pnpm-lint',
      source: 'If the build fails, run pnpm run lint and fix what it reports.',
      why: 'A three-word command where "run" appears twice, once as English and once inside the command.',
      checks: [keep('pnpm run lint')],
    },
    {
      id: 'go-mod-start',
      source: 'go mod tidy removes modules your code no longer imports.',
      why: 'A lowercase command at the very start whose first word is the English verb "go".',
      checks: [keep('go mod tidy')],
    },
    {
      id: 'rustup-no-stop',
      source: 'Your toolchain is out of date. Run rustup update stable',
      why: 'A command at the end with no full stop, whose last two words read as plain English.',
      checks: [keep('rustup update stable')],
    },
    {
      id: 'venv-flag-path',
      source: 'Create a virtual environment with python -m venv .venv before you add packages.',
      why: 'A command that ends in a dot path, followed by more English words that are not part of it.',
      checks: [keep('python -m venv .venv')],
    },
    {
      id: 'ssh-keygen-parens',
      source: 'Generate a new key (ssh-keygen -t ed25519) and paste the public half below.',
      why: 'A command with a single-dash flag inside parentheses, next to the English word "key".',
      checks: [keep('ssh-keygen -t ed25519')],
    },
    {
      id: 'palette-shortcut-start',
      source: 'Cmd+Shift+P opens the palette, where you can search every action.',
      why: 'A three-key shortcut at the very start of the text, before a verb.',
      checks: [keep('Cmd+Shift+P')],
    },
    {
      id: 'folder-shortcut-label',
      source: 'New folder: Alt+Shift+N',
      why: 'A shortcut after a colon in a short label, with nothing after it.',
      checks: [keep('Alt+Shift+N')],
    },
    {
      id: 'readme-file',
      source: 'Setup steps are in README.md at the top of the project.',
      why: 'A file name in capitals that looks like an English word shouted, with a short extension.',
      checks: [keep('README.md')],
    },
    {
      id: 'pyproject-file',
      source: 'Add the package to pyproject.toml under dependencies.',
      why: 'A file name made of English parts, followed by a section name that is also English.',
      checks: [keep('pyproject.toml')],
    },
    {
      id: 'backup-zip-date',
      source: 'Your backup is ready: backup-2026-12-01.zip (148 MB)',
      why: 'A file name holding a date that a model may rewrite in local order, between a colon and parentheses.',
      checks: [keep('backup-2026-12-01.zip')],
    },
    {
      id: 'subtitle-file',
      source: 'Upload subtitles_es.srt to add Spanish captions.',
      why: 'A file name that contains the English word "subtitles" and a language code repeated in the sentence.',
      checks: [keep('subtitles_es.srt')],
    },
    {
      id: 'calendar-file-end',
      source: 'Add the schedule to your calendar by opening team-offsite.ics.',
      why: 'A file name of English words at the end, followed by a full stop that is not part of it.',
      checks: [keep('team-offsite.ics')],
    },
    {
      id: 'nginx-log-path',
      source: 'Check /var/log/nginx/error.log for the full message.',
      why: 'An absolute path whose last part joins the English words "error" and "log".',
      checks: [keep('/var/log/nginx/error.log')],
    },
    {
      id: 'downloads-path',
      source: 'Your export was saved to ~/Downloads/exports',
      why: 'A home path of English folder names that the operating system itself shows translated.',
      checks: [keep('~/Downloads/exports')],
    },
    {
      id: 'appdata-path',
      source: 'Clear the cache by deleting %APPDATA%\\Wrenfield\\cache and reopening the app.',
      why: 'A Windows path that starts with a percent variable and ends in the word "cache" from the sentence.',
      checks: [keep('%APPDATA%\\Wrenfield\\cache')],
    },
    {
      id: 'https-url',
      source: 'Manage your invoices at https://app.quarrylane.com/account/invoices at any time.',
      why: 'A full URL with a scheme whose path repeats the English words "account" and "invoices".',
      checks: [keep('https://app.quarrylane.com/account/invoices')],
    },
    {
      id: 'no-reply-email',
      source: 'Add no-reply@sablecove.net to your contacts so our emails do not land in spam.',
      why: 'An email address whose local part is the hyphenated English phrase "no reply".',
      checks: [keep('no-reply@sablecove.net')],
    },
    {
      id: 'router-ip',
      source: 'Open 192.168.0.1 in your browser to reach the router settings.',
      why: 'An IP address that a model may read as a number and write with local separators.',
      checks: [keep('192.168.0.1')],
    },
    {
      id: 'api-base-semicolon',
      source:
        'All requests now go to api.tinmarsh.dev/v2; the old address stops working next month.',
      why: 'A host and path followed by a semicolon, which is easy to swallow into the token.',
      checks: [keep('api.tinmarsh.dev/v2')],
    },
    {
      id: 'env-assignment',
      source: 'Set NODE_ENV=production before you build for release.',
      why: 'A variable assignment whose value is the English word "production".',
      checks: [keep('NODE_ENV=production')],
    },
    {
      id: 'secret-prefix-parens',
      source: 'Paste the signing secret (it starts with whsec_) into the field below.',
      why: 'A key prefix with a trailing underscore right before a closing parenthesis.',
      checks: [keep('whsec_')],
    },
    {
      id: 'camel-key-false',
      source: 'Set autoSave to false in your workspace file if you prefer to save by hand.',
      why: 'A camel case setting and the value "false", both plain English words a model will translate.',
      checks: [keep('autoSave'), keep('false')],
    },
    {
      id: 'dotted-setting',
      source: 'Change editor.fontSize to make the text in every tab larger.',
      why: 'A dotted setting name built from English words, beside the ordinary word "text".',
      checks: [keep('editor.fontSize')],
    },
    {
      id: 'handler-call',
      source: 'This form has no onSubmit() handler yet, so nothing happens when people press Send.',
      why: 'A function name with empty parentheses, in a sentence that also names a button that is translated.',
      checks: [keep('onSubmit()')],
    },
    {
      id: 'slow-query',
      source: 'Slow query: SELECT id FROM orders WHERE paid = 0 took 4.2 seconds.',
      why: 'A SQL statement of English words in capitals that runs straight into the rest of the sentence.',
      checks: [keep('SELECT id FROM orders WHERE paid = 0')],
    },
    {
      id: 'conn-refused-parens',
      source: 'Could not reach the database (ECONNREFUSED).',
      why: 'A system error code in parentheses at the end, which reads like a long acronym.',
      checks: [keep('ECONNREFUSED')],
    },
    {
      id: 'decline-code',
      source: 'Payment declined with code do_not_honor. Ask your bank why.',
      why: 'A lowercase code made of English words joined by underscores, which reads as a phrase.',
      checks: [keep('do_not_honor')],
    },
    {
      id: 'invoice-id',
      source: 'Invoice INV-2026-0091 was sent to your accountant.',
      why: 'An invoice id that contains a year and follows the word it abbreviates.',
      checks: [keep('INV-2026-0091')],
    },
    {
      id: 'workspace-uuid',
      source: 'Workspace ID: 3f9a2c71-8d4e-4b0a-9c55-1e7d2a6b0f13',
      why: 'A long hyphenated id after a colon, which a model may shorten or break across lines.',
      checks: [keep('3f9a2c71-8d4e-4b0a-9c55-1e7d2a6b0f13')],
    },
    {
      id: 'booking-reference',
      source: 'Your booking reference is HQMZRT. Show it at the desk.',
      why: 'A reference of capital letters only, with no digits, which looks like an acronym.',
      checks: [keep('HQMZRT')],
    },
    {
      id: 'tracking-carrier',
      source: 'Tracking number 1Z84E7V20398765413 (UPS)',
      why: 'A long tracking number beside a carrier name in parentheses that is also the English word "ups".',
      checks: [keep('1Z84E7V20398765413'), keep('UPS')],
    },
    {
      id: 'licence-key',
      source: 'Licence key K7P2-9WXM-4TQD-H8RL is already in use on two devices.',
      why: 'A licence key of four hyphenated groups that mix letters and digits.',
      checks: [keep('K7P2-9WXM-4TQD-H8RL')],
    },
    {
      id: 'branch-name',
      source: 'Branch fix/login-loop is 3 commits behind.',
      why: 'A branch name with a slash, made of the English words "fix", "login" and "loop".',
      checks: [keep('fix/login-loop')],
    },
    {
      id: 'container-image',
      source: 'Pull ghcr.io/marrowlabs/agent:latest to get the newest agent.',
      why: 'An image name whose tag is the English word "latest", which the sentence repeats as "newest".',
      checks: [keep('ghcr.io/marrowlabs/agent:latest')],
    },
    {
      id: 'cron-schedule',
      source: 'Runs on the schedule 0 9 * * 1 (weekly, at 9:00).',
      why: 'A cron expression of digits and stars that a model may drop or rewrite as words.',
      checks: [keep('0 9 * * 1')],
    },
    {
      id: 'file-pattern',
      source: 'Only files that match ^scan_\\d+\\.tif$ are imported.',
      why: 'A regular expression with backslashes and anchors, in the middle of the sentence.',
      checks: [keep('^scan_\\d+\\.tif$')],
    },
    {
      id: 'merge-tag',
      source: 'Insert *|FNAME|* in the subject line to greet each reader by name.',
      why: 'A merge tag of symbols around a short capital word that abbreviates "first name".',
      checks: [keep('*|FNAME|*')],
    },
    {
      id: 'emoji-shortcode',
      source: 'React with :thumbsup: to approve the request.',
      why: 'An emoji shortcode between colons made of English words, which a model may turn into an emoji.',
      checks: [keep(':thumbsup:')],
    },
    {
      id: 'quoted-folder-name',
      source: 'Renamed the folder to "Tax stuff 2026".',
      why: 'A folder name the user typed, in casual English, with the full stop outside the quotes.',
      checks: [keep('Tax stuff 2026')],
    },
    {
      id: 'quoted-network-name',
      source: 'Connected to "Attic Router 5G". The signal is strong.',
      why: 'A network name the user chose, in title case, which reads like a product description.',
      checks: [keep('Attic Router 5G')],
    },
    {
      id: 'single-quoted-search',
      source: "No contacts match 'mum'.",
      why: 'A one-word search in single quotes, a family word that every language has its own word for.',
      checks: [keep('mum')],
    },
    {
      id: 'curly-quoted-status',
      source: 'Your status is set to “On leave until the 15th” for everyone in the team.',
      why: 'A status the user typed, in curly quotes, holding an ordinal that would be rewritten outside quotes.',
      checks: [keep('On leave until the 15th')],
    },
    {
      id: 'confirm-workspace-name',
      source: 'To confirm, type the workspace name: fogbank-studio',
      why: 'A name the user must type exactly, after a colon at the end, without quotes.',
      checks: [keep('fogbank-studio')],
    },
    {
      id: 'dotted-handle',
      source: 'Thanks to @jonah.ellery for reporting this bug.',
      why: 'A handle with a dot inside it, built from a person name that would be transliterated.',
      checks: [keep('@jonah.ellery')],
    },
    {
      id: 'hashtag-parens',
      source: 'Tag your listings (#plantswap) so neighbours can find them.',
      why: 'A lowercase hashtag inside parentheses, made of two English words run together.',
      checks: [keep('#plantswap')],
    },
    {
      id: 'bang-command',
      source: 'Type !rank in the chat to see your level.',
      why: 'A chat bot command that starts with an exclamation mark and is an English noun.',
      checks: [keep('!rank')],
    },
    {
      id: 'todoist-things',
      source: 'Sync your tasks with Todoist or Things.',
      why: 'Two apps at the end of a list, one of them the plain English word "things".',
      checks: [keep('Todoist'), keep('Things')],
    },
    {
      id: 'bear-import',
      source: 'Import notes from Bear, including tags and pinned notes.',
      why: 'A notes app named after an animal, followed by a comma and ordinary words.',
      checks: [keep('Bear')],
    },
    {
      id: 'excel-numbers',
      source: 'Open the sheet in Excel or Numbers to edit the totals.',
      why: 'Two spreadsheet apps, one of them the English word "numbers" in a sentence about totals.',
      checks: [keep('Excel'), keep('Numbers')],
    },
    {
      id: 'monday-dot-com',
      source: 'Sign in with your monday.com account to bring over your boards.',
      why: 'A lowercase brand that contains a weekday a model will want to translate.',
      checks: [keep('monday.com')],
    },
    {
      id: 'phone-models',
      source: 'Tested on Galaxy S24 and Pixel 9.',
      why: 'Two phone models whose first words are the English nouns "galaxy" and "pixel".',
      checks: [keep('Galaxy S24'), keep('Pixel 9')],
    },
    {
      id: 'figma-link',
      source: 'Paste a Figma link here to preview the frame.',
      why: 'A brand used as an adjective before "link", in a sentence of design words.',
      checks: [keep('Figma')],
    },
    {
      id: 'vscode-name',
      source: 'Open the folder in Visual Studio Code to edit the theme.',
      why: 'A three-word product name made of English words, one of them "code".',
      checks: [keep('Visual Studio Code')],
    },
    {
      id: 'possessive-brand',
      source: "Wrenfield's new timeline shows every change in order.",
      why: 'An invented brand with an English possessive at the start, which most languages cannot attach.',
      checks: [keep('Wrenfield')],
    },
    {
      id: 'bic-label',
      source: 'BIC: COBADEFFXXX',
      why: 'A bank code of capital letters after a colon, where the label before it may be translated.',
      checks: [keep('COBADEFFXXX')],
    },
  ],
};

/** Texts with quotes, capitals, abbreviations and numbers where every word should be translated. */
const held3Translate: Suite = {
  name: 'held3-translate',
  title: 'Held out 3: special-looking words that should be translated',
  cases: [
    {
      id: 'quoted-button-label',
      source: 'Tap "Add to cart" and choose a size.',
      why: 'A quoted button label that must match the translated button, so it is translated, not kept.',
      checks: [],
    },
    {
      id: 'quoted-help-article',
      source: 'Read "How to split a bill with friends" in the Help section.',
      why: 'A quoted help article title in sentence case, which looks like text the user typed.',
      checks: [],
    },
    {
      id: 'scare-quotes',
      source: 'Our "no questions asked" returns cover 60 days.',
      why: 'A quoted phrase used for emphasis, which is a stock expression in every language.',
      checks: [],
    },
    {
      id: 'quoted-review-end',
      source: 'One buyer in Leeds wrote: "Arrived early and packed with care."',
      why: 'A quoted customer review after a colon at the end, which is speech and is translated.',
      checks: [],
    },
    {
      id: 'quoted-book-title',
      source: 'This month the book club is reading "The Quiet Orchard".',
      why: 'A quoted book title in title case, with the full stop outside the quotes.',
      checks: [],
    },
    {
      id: 'quoted-episode-title',
      source: 'Listen to episode 12, "Pricing Your First Product", on any podcast app.',
      why: 'A quoted episode title in title case between commas, which reads like a product name.',
      checks: [],
    },
    {
      id: 'single-quoted-advice',
      source: "The coach's tip for week one: 'Start slower than you think.'",
      why: 'Advice in single quotes after an apostrophe, which is speech and is translated.',
      checks: [],
    },
    {
      id: 'caps-not',
      source: 'Do NOT unplug the device while the update is running.',
      why: 'A word in capitals for emphasis, which looks like a constant or a typed word.',
      checks: [],
    },
    {
      id: 'caps-all',
      source: 'This permanently erases ALL photos on the card.',
      why: 'A capitalised quantity word in the middle of a warning.',
      checks: [],
    },
    {
      id: 'caps-banner',
      source: 'SUMMER SALE NOW ON',
      why: 'A banner written entirely in capitals, where every word looks like a code.',
      checks: [],
    },
    {
      id: 'approx-abbreviation',
      source: 'Delivery in approx. 3 days.',
      why: 'An English abbreviation with a dot that each language shortens its own way.',
      checks: [],
    },
    {
      id: 'ie-abbreviation',
      source: 'Bring a valid document, i.e. a passport or driving licence.',
      why: 'A Latin abbreviation with two dots that most languages replace.',
      checks: [],
    },
    {
      id: 'seat-number',
      source: 'Seat No. 14 is by the window.',
      why: 'A capitalised abbreviation that is also the English word "no", before a number.',
      checks: [],
    },
    {
      id: 'asap',
      source: 'Please reply ASAP so we can hold your room.',
      why: 'An English acronym in capitals that other languages write as a phrase.',
      checks: [],
    },
    {
      id: 'fyi-label',
      source: 'FYI: the office closes early before public holidays.',
      why: 'An English acronym before a colon at the start of the text.',
      checks: [],
    },
    {
      id: 'versus',
      source: 'Compare plans: monthly vs. yearly',
      why: 'A short abbreviation with a dot between two words, at the end with no full stop.',
      checks: [],
    },
    {
      id: 'cv-max-size',
      source: 'Attach a CV or cover letter (max. 5 MB).',
      why: 'An acronym that German and Russian replace with their own word, and an abbreviation in parentheses.',
      checks: [],
    },
    {
      id: 'zip-code',
      source: 'Enter your ZIP code to see delivery times.',
      why: 'A US acronym in capitals that every language replaces with its word for a postcode.',
      checks: [],
    },
    {
      id: 'q-and-a',
      source: 'Join the live Q&A after the talk.',
      why: 'A short form with an ampersand that most languages write as a word.',
      checks: [],
    },
    {
      id: 'diy-kits',
      source: 'DIY kits ship with every tool you need.',
      why: 'An English acronym at the start of the text that other languages translate.',
      checks: [],
    },
    {
      id: 'decades-apostrophe',
      source: "Denim from the '90s is back in our autumn range.",
      why: 'A decade written with an apostrophe and two digits, which no other language writes that way.',
      checks: [],
    },
    {
      id: 'century',
      source: 'Restored chairs from the late 19th century.',
      why: 'An ordinal with an English suffix that some languages write in Roman numerals.',
      checks: [],
    },
    {
      id: 'roman-chapter',
      source: 'Chapter IV is now available to read.',
      why: 'A Roman numeral in capitals that looks like an acronym or a code.',
      checks: [],
    },
    {
      id: 'battery-watts',
      source: 'The battery lasts up to 18 hours and charges at 65 W.',
      why: 'A unit of one capital letter that looks like a single-letter code.',
      checks: [],
    },
    {
      id: 'imperial-units',
      source: 'The box measures 12 x 8 inches and weighs 3 lb.',
      why: 'An "x" between numbers and a short unit with a full stop after it.',
      checks: [],
    },
    {
      id: 'storage-temperature',
      source: 'Store below 25 °C, away from sunlight.',
      why: 'A temperature with a space before the unit, followed by a comma.',
      checks: [],
    },
    {
      id: 'us-date',
      source: 'Your trial ends on 12/31/2026.',
      why: 'A date in US order with slashes, which looks like a path and must be reordered.',
      checks: [],
    },
    {
      id: 'date-range',
      source: 'Classes start on 6 October and end in mid-December.',
      why: 'A month after a day number and another month inside a hyphenated word.',
      checks: [],
    },
    {
      id: 'short-month-label',
      source: 'Next payment: 3 Feb 2027',
      why: 'A short month name after a colon at the end, which looks like a code.',
      checks: [],
    },
    {
      id: 'weekday-short-forms',
      source: 'Open Mon to Sat, 9:00 to 18:00.',
      why: 'Short weekday names that look like codes, beside times in 24-hour form.',
      checks: [],
    },
    {
      id: 'dollar-refund',
      source: 'Your refund of $1,249.50 is on its way.',
      why: 'An amount with a thousands comma and a decimal point that German and French swap.',
      checks: [],
    },
    {
      id: 'euro-shipping',
      source: 'Shipping costs €4.99 within Ireland.',
      why: 'A euro amount with the sign in front, which many languages move to the end.',
      checks: [],
    },
    {
      id: 'pound-threshold',
      source: 'Spend another £20 to get free delivery.',
      why: 'A pound amount in the middle of an offer, which some scripts write with a local word.',
      checks: [],
    },
    {
      id: 'battery-percent',
      source: 'Battery at 12%. Plug in soon.',
      why: 'A percent that French writes with a space and Arabic writes with its own sign.',
      checks: [],
    },
    {
      id: 'million-users',
      source: 'Over 2.5 million people use the app every month.',
      why: 'A decimal before "million", which Japanese, Chinese and Korean count in other units.',
      checks: [],
    },
    {
      id: 'feature-quick-add',
      source: 'Use Quick Add to create a task from anywhere.',
      why: 'A feature name in title case that reads like a product but is translated in the app.',
      checks: [],
    },
    {
      id: 'dark-mode-start',
      source: 'Dark Mode is now on for all your devices.',
      why: 'A setting name in title case at the start, where it looks like a brand.',
      checks: [],
    },
    {
      id: 'gold-members',
      source: 'Gold members get early access to every sale.',
      why: 'A tier named after a metal, at the start where its capital proves nothing.',
      checks: [],
    },
    {
      id: 'status-label',
      source: 'Status: Delivered',
      why: 'A capitalised status after a colon with nothing around it, which looks like a fixed value.',
      checks: [],
    },
    {
      id: 'faq-heading',
      source: 'Frequently Asked Questions',
      why: 'A page heading in title case with no sentence around it.',
      checks: [],
    },
    {
      id: 'danube-tours',
      source: 'Boat tours on the Danube run from spring to autumn.',
      why: 'A river with a different name in German, Polish and Russian.',
      checks: [],
    },
    {
      id: 'professor-title',
      source: 'Prof. Lindqvist will lead the workshop.',
      why: 'A title abbreviation at the start and a family name that other scripts transliterate.',
      checks: [],
    },
    {
      id: 'boxing-day',
      source: 'Orders placed after 20 December arrive after Boxing Day.',
      why: 'A holiday name of two English words that each language names in its own way.',
      checks: [],
    },
    {
      id: 'caption-languages',
      source: 'Captions are available in Portuguese and Tamil.',
      why: 'Two capitalised language names at the end of the sentence, each with a local name.',
      checks: [],
    },
    {
      id: 'dutch-belgian',
      source: 'Dutch and Belgian customers can pay by bank transfer.',
      why: 'Two nationality adjectives at the start of the text.',
      checks: [],
    },
    {
      id: 'august-orders',
      source: 'August orders ship from our new warehouse.',
      why: 'A month that is also an English adjective, at the start of the text.',
      checks: [],
    },
  ],
};

export const SUITES: readonly Suite[] = [held3Keep, held3Translate];
