import { keep, type Suite } from '../../src/case.ts';

/**
 * Held-out test data for the rule that guesses which words must reach the reader unchanged.
 * No name, command, file, domain, key or sentence here appears in benchmarks/suites/.
 */

/** Texts where a token must arrive unchanged in every language. */
const heldKeep: Suite = {
  name: 'held-keep',
  title: 'Held out: tokens that must stay unchanged',
  cases: [
    {
      id: 'git-push',
      source: 'Run git push origin main to publish your branch.',
      why: 'A command with ordinary words like "push" and "main" that a model may translate.',
      checks: [keep('git push origin main')],
    },
    {
      id: 'pip-install',
      source: 'Install the client with pip install tallyhq, then restart your terminal.',
      why: 'A command followed by a comma, so the end of the command must be found by meaning.',
      checks: [keep('pip install tallyhq')],
    },
    {
      id: 'docker-compose',
      source: 'If the page stays blank, run docker compose up again.',
      why: 'A command at the end of the sentence whose last word "up" reads as English.',
      checks: [keep('docker compose up')],
    },
    {
      id: 'brew-upgrade',
      source: 'On a Mac, type brew upgrade quillcast to get the latest build.',
      why: 'A lowercase command in the middle of a sentence, next to the brand word "Mac".',
      checks: [keep('brew upgrade quillcast')],
    },
    {
      id: 'function-key',
      source: 'Select a layer and press F2 to rename it.',
      why: 'A two-character key name that looks like a code or a cell reference.',
      checks: [keep('F2')],
    },
    {
      id: 'mac-symbols',
      source: 'Tip: ⌘⇧D duplicates the selected card.',
      why: 'A shortcut written in key symbols right after a colon, with no Latin letters but one.',
      checks: [keep('⌘⇧D')],
    },
    {
      id: 'spreadsheet-file',
      source: 'We could not read ledger_q3.xlsx because the file is empty.',
      why: 'A file name with an underscore and an extension, inside an error sentence.',
      checks: [keep('ledger_q3.xlsx')],
    },
    {
      id: 'config-path',
      source: 'Your preferences are stored in ~/.config/orbitly/settings.json on this computer.',
      why: 'A path whose last part is the English word "settings", which must not be translated.',
      checks: [keep('~/.config/orbitly/settings.json')],
    },
    {
      id: 'status-domain',
      source: 'Open status.fernway.io to see live uptime for every region.',
      why: 'A domain that starts with an English word and has no https in front of it.',
      checks: [keep('status.fernway.io')],
    },
    {
      id: 'guide-url',
      source: 'Read the migration guide at help.pallet.so/guides/migrate before you upgrade.',
      why: 'A URL whose path repeats English words from the sentence around it.',
      checks: [keep('help.pallet.so/guides/migrate')],
    },
    {
      id: 'receipt-email',
      source: 'Questions about this receipt? Write to receipts@lumora.shop.',
      why: 'An email address at the end of a sentence, followed by a full stop that is not part of it.',
      checks: [keep('receipts@lumora.shop')],
    },
    {
      id: 'access-key-prefix',
      source: 'Access key IDs begin with AKIA and are 20 characters long.',
      why: 'A four-letter uppercase prefix that looks like an acronym a translator could expand.',
      checks: [keep('AKIA')],
    },
    {
      id: 'env-var-start',
      source: 'DATABASE_URL is not set. Add it before you start the server.',
      why: 'An environment variable at the very start of the text, where capitals prove nothing.',
      checks: [keep('DATABASE_URL')],
    },
    {
      id: 'env-var-parentheses',
      source: 'Paste your map token (PUBLIC_MAP_TOKEN) into the project settings.',
      why: 'An environment variable in parentheses that repeats the English words just before it.',
      checks: [keep('PUBLIC_MAP_TOKEN')],
    },
    {
      id: 'firmware-version',
      source: 'Firmware v3.12.0 fixes the pairing bug on older speakers.',
      why: 'A version with a v prefix and a two-digit part that a model may read as a decimal.',
      checks: [keep('v3.12.0')],
    },
    {
      id: 'hashtag',
      source: 'Share your setup with #DeskTour for a chance to be featured.',
      why: 'A hashtag made of two English words in camel case.',
      checks: [keep('#DeskTour')],
    },
    {
      id: 'social-handle',
      source: 'For outage updates, follow @quillcast_help.',
      why: 'A handle at the end of the sentence that contains the English word "help".',
      checks: [keep('@quillcast_help')],
    },
    {
      id: 'no-results',
      source: 'No results for "blue ceramic mug". Check the spelling or try fewer words.',
      why: 'A quoted search the user typed, made of plain English words that invite translation.',
      checks: [keep('blue ceramic mug')],
    },
    {
      id: 'type-to-confirm',
      source: 'Type DELETE to confirm that you want to remove this workspace.',
      why: 'A word the user must type exactly; a translated word would never match the check.',
      checks: [keep('DELETE')],
    },
    {
      id: 'error-code',
      source: 'Upload stopped with ERR_TIMEOUT. Check your connection and try again.',
      why: 'An error code built from English words joined by an underscore.',
      checks: [keep('ERR_TIMEOUT')],
    },
    {
      id: 'icloud-dropbox',
      source: 'Back up your notes to iCloud Drive or Dropbox.',
      why: 'Two storage brands, one with a lowercase first letter and one that ends in "box".',
      checks: [keep('iCloud Drive'), keep('Dropbox')],
    },
    {
      id: 'whatsapp-code',
      source: 'We can send your login code by text message or WhatsApp.',
      why: 'A brand with a capital in the middle, listed beside a generic channel that is translated.',
      checks: [keep('WhatsApp')],
    },
    {
      id: 'basecamp-import',
      source: 'Import your projects and to-dos from Basecamp in one step.',
      why: 'A product name that is also an English word for a camp.',
      checks: [keep('Basecamp')],
    },
    {
      id: 'zoom-call',
      source: 'Start a Zoom call from any task without leaving the page.',
      why: 'A product name that is also an English verb, used here as an adjective before "call".',
      checks: [keep('Zoom')],
    },
    {
      id: 'discord-invite',
      source: 'Invite members from Discord, then assign them roles here.',
      why: 'A product name that is also an English noun for disagreement.',
      checks: [keep('Discord')],
    },
    {
      id: 'loom-video',
      source: 'Record a Loom and attach it to the ticket.',
      why: 'A product name used as a noun for a video, and also a word for a weaving machine.',
      checks: [keep('Loom')],
    },
    {
      id: 'lantern-start',
      source: 'Lantern now shows who viewed each shared page.',
      why: 'An invented product named with an English word, at the start where any word is capitalised.',
      checks: [keep('Lantern')],
    },
    {
      id: 'team-plan',
      source: 'Your workspace moves to the Team plan on the next billing date.',
      why: 'A plan name that is also the ordinary word "team"; only the capital marks it as a name.',
      checks: [keep('Team')],
    },
    {
      id: 'coupon-code',
      source: 'Use code SPRING25 at checkout to get a discount on your first order.',
      why: 'A code that mixes an English word and digits; a model may translate "spring".',
      checks: [keep('SPRING25')],
    },
    {
      id: 'slash-command',
      source: 'Type /remind in any channel to set a reminder.',
      why: 'A slash command that is an English verb, beside the noun "reminder" that is translated.',
      checks: [keep('/remind')],
    },
    {
      id: 'image-formats',
      source: 'Supported formats: .png, .jpg and .webp.',
      why: 'Three extensions in a list after a colon, each starting with a dot.',
      checks: [keep('.png'), keep('.jpg'), keep('.webp')],
    },
    {
      id: 'commit-hash',
      source: 'The site was rolled back to commit 7f3c9e1 at the request of an admin.',
      why: 'A short hash of letters and digits that a model may treat as a number.',
      checks: [keep('7f3c9e1')],
    },
    {
      id: 'localhost-port',
      source: 'The preview is running at localhost:5173.',
      why: 'A host and port joined by a colon, at the end of a sentence.',
      checks: [keep('localhost:5173')],
    },
  ],
};

/** Texts whose capitalised or special-looking words a translator should translate or transliterate. */
const heldTranslate: Suite = {
  name: 'held-translate',
  title: 'Held out: capitalised words that should be translated',
  cases: [
    {
      id: 'cities-weekday',
      source: 'Our offices in Lisbon and Toronto are closed on Monday.',
      why: 'Two cities with their own spelling in each script, and a weekday that is capitalised in English only.',
      checks: [],
    },
    {
      id: 'country-list',
      source: 'Shipping to Brazil, Mexico and Chile takes up to two weeks.',
      why: 'A list of countries at the start of the sentence, each with a local name.',
      checks: [],
    },
    {
      id: 'continents',
      source: 'Delivery is not yet available in Africa or South America.',
      why: 'Continent names, one of them two capitalised words that look like a proper name.',
      checks: [],
    },
    {
      id: 'sale-end-date',
      source: 'The sale ends on Sunday, 14 June.',
      why: 'A weekday and a month that every language names and orders in its own way.',
      checks: [],
    },
    {
      id: 'month-end',
      source: 'This offer is valid until the end of March.',
      why: 'A month name at the end of the sentence.',
      checks: [],
    },
    {
      id: 'weekly-summary',
      source: 'Every Friday we send a short summary to your inbox.',
      why: 'A weekday at the start of the sentence, where it looks like any capitalised word.',
      checks: [],
    },
    {
      id: 'cookie-policy',
      source: 'Read our Cookie Policy to learn how we use tracking.',
      why: 'A legal page name in title case that each language names with its own words.',
      checks: [],
    },
    {
      id: 'data-processing-addendum',
      source: 'The Data Processing Addendum is part of your contract with us.',
      why: 'A three-word document title that looks like a product name but is a contract term.',
      checks: [],
    },
    {
      id: 'terms-of-use',
      source: 'By signing up, you accept the Terms of Use.',
      why: 'A legal page name at the end of the sentence.',
      checks: [],
    },
    {
      id: 'california-notice',
      source: 'Privacy Notice for California Residents',
      why: 'A heading in title case with a US state that is transliterated in other scripts.',
      checks: [],
    },
    {
      id: 'accessibility-statement',
      source: 'Questions about access? See our Accessibility Statement.',
      why: 'A policy page name after a question, which reads like a product name.',
      checks: [],
    },
    {
      id: 'refund-policy-month',
      source: 'Refund Policy (updated in January)',
      why: 'A page title with a month in parentheses.',
      checks: [],
    },
    {
      id: 'settings-billing',
      source: 'Open Settings, then choose Billing to change your card.',
      why: 'Two capitalised UI labels that name screens and must match the translated menu.',
      checks: [],
    },
    {
      id: 'dashboard',
      source: 'Your Dashboard shows sales from the last 30 days.',
      why: 'A capitalised screen name that is an ordinary noun in every language.',
      checks: [],
    },
    {
      id: 'sign-in-account',
      source: 'Sign in with your Account to continue.',
      why: 'A capitalised common noun that has no special meaning.',
      checks: [],
    },
    {
      id: 'notifications-label',
      source: 'You can turn off these emails in Notifications at any time.',
      why: 'A screen name in the middle of the sentence that is the plain plural noun.',
      checks: [],
    },
    {
      id: 'help-center',
      source: 'Search the Help Center or ask the Community.',
      why: 'Two capitalised section names made of ordinary words.',
      checks: [],
    },
    {
      id: 'billing-period',
      source: 'Switch from Monthly to Annual billing and pay less.',
      why: 'Capitalised billing periods that describe a choice and are not names.',
      checks: [],
    },
    {
      id: 'paid-tier',
      source: 'Free accounts include three projects. Upgrade to a Paid plan to add more.',
      why: 'Plan words that describe price, not names, one of them at the start of the text.',
      checks: [],
    },
    {
      id: 'eu-servers',
      source: 'Your data stays on servers in the EU.',
      why: 'An acronym that is UE in French and Spanish, ЕС in Russian and EU in German.',
      checks: [],
    },
    {
      id: 'un-agencies',
      source: 'We work with UN agencies to deliver food and medicine.',
      why: 'An acronym that is ONU in French and Spanish and ООН in Russian.',
      checks: [],
    },
    {
      id: 'photo-id',
      source: 'Upload a photo ID to verify your identity.',
      why: 'An abbreviation each language replaces with its own word for an identity document.',
      checks: [],
    },
    {
      id: 'canada-taxes',
      source: 'GST and HST are added to orders shipped within Canada.',
      why: 'Tax acronyms that have their own forms in French, next to a country name.',
      checks: [],
    },
    {
      id: 'sales-tax-label',
      source: 'Sales Tax: calculated at checkout',
      why: 'A capitalised label before a colon that is a common tax term.',
      checks: [],
    },
    {
      id: 'support-team',
      source: 'Contact our Customer Support Team for help with refunds.',
      why: 'A title-case team name that is a description, not a brand.',
      checks: [],
    },
    {
      id: 'head-of-product',
      source: 'Our Head of Product will reply within a day.',
      why: 'A job title in title case that each language translates.',
      checks: [],
    },
    {
      id: 'account-owner',
      source: 'Only the Account Owner can delete this workspace.',
      why: 'A capitalised role name that is a plain description of the role.',
      checks: [],
    },
    {
      id: 'doctor-title',
      source: 'Dr. Patel is available for video visits on Thursday.',
      why: 'A title abbreviation each language writes differently, a person name to transliterate, and a weekday.',
      checks: [],
    },
    {
      id: 'table-ready',
      source: 'Mr. and Mrs. Okafor, your table is ready.',
      why: 'Two courtesy titles that each language replaces, before a family name.',
      checks: [],
    },
    {
      id: 'holiday-closure',
      source: 'We are closed for Christmas and New Year.',
      why: 'Holiday names that have a fixed local name in each language.',
      checks: [],
    },
    {
      id: 'diwali-shipping',
      source: 'Orders placed during Diwali may ship a little later.',
      why: 'A holiday name that is transliterated in most scripts.',
      checks: [],
    },
    {
      id: 'lunar-new-year',
      source: 'Happy Lunar New Year from all of us!',
      why: 'A holiday greeting whose name differs in Chinese, Korean and Japanese.',
      checks: [],
    },
    {
      id: 'data-region',
      source: 'Choose Europe (Frankfurt) as your data region.',
      why: 'A continent and a city in parentheses that look like a fixed option label.',
      checks: [],
    },
    {
      id: 'ships-from',
      source: 'Ships from: Rotterdam, Netherlands',
      why: 'A city and a country after a colon, with no sentence around them.',
      checks: [],
    },
    {
      id: 'mena-team',
      source: 'The Middle East and North Africa team answers questions in Arabic.',
      why: 'Region names and a language name, all capitalised, inside a team description.',
      checks: [],
    },
  ],
};

export const SUITES: readonly Suite[] = [heldKeep, heldTranslate];
