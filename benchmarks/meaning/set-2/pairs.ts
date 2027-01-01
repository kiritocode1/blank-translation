// Held-out English interface texts for testing a translation meaning check.
// Each pair is a real-looking source text and a twin with exactly one meaning
// change. Translating the twin and pairing it with the source gives a known
// wrong translation. Translating the source itself gives the matching right one.
// Written without knowledge of how the check works or of any other test data.

export type MeaningPair = {
  readonly id: string;
  readonly kind:
    | 'negation'
    | 'opposite'
    | 'time'
    | 'quantity'
    | 'condition'
    | 'modality'
    | 'dropped'
    | 'roles'
    | 'object';
  readonly source: string;
  readonly twin: string;
  readonly why: string;
};

export const PAIRS: readonly MeaningPair[] = [
  // Negation: "not", "never", "cannot" or "no" added or removed.
  {
    id: 'negation-carry-on-included',
    kind: 'negation',
    source: 'A carry-on bag is included in your fare.',
    twin: 'A carry-on bag is not included in your fare.',
    why: 'A traveller told the bag is not included may pay for one they already have.',
  },
  {
    id: 'negation-lights-off-when-away',
    kind: 'negation',
    source:
      'The lights in every room will turn off automatically when the last person leaves the house.',
    twin: 'The lights in every room will not turn off automatically when the last person leaves the house.',
    why: 'The user cannot tell whether the house will be left lit while empty.',
  },
  {
    id: 'negation-exam-resume',
    kind: 'negation',
    source: 'You can leave the exam and come back to it later. Your answers are saved as you go.',
    twin: 'You cannot leave the exam and come back to it later. Your answers are saved as you go.',
    why: 'A student is told the reverse of the rule and may sit the exam under the wrong assumption.',
  },
  {
    id: 'negation-application-fee-refund',
    kind: 'negation',
    source: 'The application fee can be refunded if your request is turned down.',
    twin: 'The application fee cannot be refunded if your request is turned down.',
    why: 'An applicant may not claim back a fee they are owed.',
  },
  {
    id: 'negation-read-receipts',
    kind: 'negation',
    source: 'Other people can see when you have read their messages.',
    twin: 'Other people cannot see when you have read their messages.',
    why: 'The user believes their reading activity is private when it is not.',
  },
  {
    id: 'negation-game-progress-saved',
    kind: 'negation',
    source: 'Your progress is saved when you quit the game.',
    twin: 'Your progress is not saved when you quit the game.',
    why: 'A player may avoid quitting, or expect to lose progress that is actually kept.',
  },
  {
    id: 'negation-dental-cover',
    kind: 'negation',
    source: 'This plan covers dental treatment.',
    twin: 'This plan does not cover dental treatment.',
    why: 'A customer may buy a second policy, or skip treatment they are covered for.',
  },
  {
    id: 'negation-never-share-workouts',
    kind: 'negation',
    source: 'We never share your workout data with advertisers.',
    twin: 'We share your workout data with advertisers.',
    why: 'Removing "never" turns a privacy promise into a statement that the data is shared.',
  },
  {
    id: 'negation-delete-invoice-payments',
    kind: 'negation',
    source:
      'Deleting this invoice also deletes the payments recorded against it. Export the payment history first if you need to keep it.',
    twin: 'Deleting this invoice does not delete the payments recorded against it. Export the payment history first if you need to keep it.',
    why: 'An accountant may delete the invoice without exporting and lose payment records they thought were safe.',
  },
  {
    id: 'negation-late-cancellation-fee',
    kind: 'negation',
    source: 'You will be charged a fee if you cancel less than a day before your appointment.',
    twin: 'You will not be charged a fee if you cancel less than a day before your appointment.',
    why: 'A patient may cancel late expecting no charge and then be billed.',
  },
  {
    id: 'negation-offline-maps',
    kind: 'negation',
    source:
      'Downloaded maps work without a signal, so you can still find your way when you are travelling abroad without a data plan.',
    twin: 'Downloaded maps do not work without a signal, so you will need a data plan to find your way when you are travelling abroad.',
    why: 'A traveller may not bother downloading maps they could have relied on offline.',
  },

  // Opposite: an action or state swapped for its opposite.
  {
    id: 'opposite-dial-raises-temperature',
    kind: 'opposite',
    source: 'Turning the dial to the right raises the temperature.',
    twin: 'Turning the dial to the right lowers the temperature.',
    why: 'The user turns the heating the wrong way.',
  },
  {
    id: 'opposite-door-locks-at-night',
    kind: 'opposite',
    source: 'The front door will lock automatically at night.',
    twin: 'The front door will unlock automatically at night.',
    why: 'A household may think the door is open at night, or secured when it is not.',
  },
  {
    id: 'opposite-group-notifications-off',
    kind: 'opposite',
    source: 'Notifications for this group are turned off.',
    twin: 'Notifications for this group are turned on.',
    why: 'The user misreads the current setting and misses messages or is flooded by them.',
  },
  {
    id: 'opposite-quiz-passed',
    kind: 'opposite',
    source: 'You passed the quiz.',
    twin: 'You failed the quiz.',
    why: 'The student gets the reverse of their actual result.',
  },
  {
    id: 'opposite-claim-approved',
    kind: 'opposite',
    source: 'Your claim has been approved. We will write to you to explain the next steps.',
    twin: 'Your claim has been rejected. We will write to you to explain the next steps.',
    why: 'A customer told their claim was rejected may give up on money they are owed.',
  },
  {
    id: 'opposite-enemies-stronger',
    kind: 'opposite',
    source: 'Enemies get stronger each time you lose a round.',
    twin: 'Enemies get weaker each time you lose a round.',
    why: 'The player misunderstands how difficulty changes and plans the wrong strategy.',
  },
  {
    id: 'opposite-resting-heart-rate',
    kind: 'opposite',
    source:
      'Your resting heart rate went up this week. This can happen when you sleep less or feel unwell.',
    twin: 'Your resting heart rate went down this week. This can happen when you sleep less or feel unwell.',
    why: 'A user may ignore a health trend that the app was pointing out.',
  },
  {
    id: 'opposite-price-dropped',
    kind: 'opposite',
    source: 'The price of this item has dropped since you added it to your basket.',
    twin: 'The price of this item has risen since you added it to your basket.',
    why: 'A shopper may abandon a purchase that became cheaper.',
  },
  {
    id: 'opposite-show-location',
    kind: 'opposite',
    source:
      'Switching this on will show your location to everyone in the group while you are sharing a trip, including people you have not met.',
    twin: 'Switching this on will hide your location from everyone in the group while you are sharing a trip, including people you have not met.',
    why: 'The user may switch on location sharing believing it hides them from strangers.',
  },
  {
    id: 'opposite-tax-refund-owe',
    kind: 'opposite',
    source:
      'Based on what you have entered so far, you are likely to get money back from the tax office this year.',
    twin: 'Based on what you have entered so far, you are likely to owe money to the tax office this year.',
    why: 'The user plans their finances around the wrong direction of payment.',
  },
  {
    id: 'opposite-seat-upgraded',
    kind: 'opposite',
    source:
      'Your seat has been upgraded to a larger cabin at no extra cost, and your new boarding pass is ready to download.',
    twin: 'Your seat has been downgraded to a smaller cabin at no extra cost, and your new boarding pass is ready to download.',
    why: 'A traveller may complain or ask for compensation over a change that was in their favour.',
  },
  {
    id: 'opposite-dark-mode-sunset',
    kind: 'opposite',
    source:
      'Dark mode will switch on automatically at sunset and stay on until the morning, wherever you are in the world.',
    twin: 'Dark mode will switch off automatically at sunset and stay off until the morning, wherever you are in the world.',
    why: 'The user is told the setting does the reverse of what it does.',
  },

  // Time: time, day, order or duration changed.
  {
    id: 'time-delivery-tuesday',
    kind: 'time',
    source: 'Your order will arrive on Tuesday.',
    twin: 'Your order will arrive on Thursday.',
    why: 'The customer may not be home on the real delivery day.',
  },
  {
    id: 'time-essay-before-lesson',
    kind: 'time',
    source: 'Submit your essay before the lesson starts.',
    twin: 'Submit your essay after the lesson starts.',
    why: 'A student submits late and may lose marks.',
  },
  {
    id: 'time-check-in-opens',
    kind: 'time',
    source:
      'Online check-in opens the day before your flight. You will need your booking reference and passport.',
    twin: 'Online check-in opens the morning of your flight. You will need your booking reference and passport.',
    why: 'A traveller may wait too long and lose seat choices, or try too early and think check-in is broken.',
  },
  {
    id: 'time-heating-then-water',
    kind: 'time',
    source:
      'When you tap the boost button, the heating turns on first, and then the hot water starts to warm up a little later.',
    twin: 'When you tap the boost button, the hot water starts to warm up first, and then the heating turns on a little later.',
    why: 'The user misunderstands the order and may expect hot water sooner than it comes.',
  },
  {
    id: 'time-cover-starts-on-payment',
    kind: 'time',
    source: 'Your cover starts on the day you pay, not the day you apply.',
    twin: 'Your cover starts on the day you apply, not the day you pay.',
    why: 'A customer may think they are insured during a gap when they are not.',
  },
  {
    id: 'time-winter-event-ends',
    kind: 'time',
    source: 'The winter event ends this weekend. Collect your rewards before it closes.',
    twin: 'The winter event ends next weekend. Collect your rewards before it closes.',
    why: 'A player may miss the rewards by waiting an extra week.',
  },
  {
    id: 'time-stretch-reminder-morning',
    kind: 'time',
    source: 'We will remind you to stretch every morning.',
    twin: 'We will remind you to stretch every evening.',
    why: 'The user sets up a routine around the wrong time of day.',
  },
  {
    id: 'time-messages-disappear-week',
    kind: 'time',
    source:
      'Messages in this chat disappear after a week, so save anything you want to keep before then.',
    twin: 'Messages in this chat disappear after a day, so save anything you want to keep before then.',
    why: 'The user may lose messages sooner than they plan for.',
  },
  {
    id: 'time-tax-return-due',
    kind: 'time',
    source:
      'Your tax return is due at the end of the month. Late returns may be charged a penalty.',
    twin: 'Your tax return is due at the end of the year. Late returns may be charged a penalty.',
    why: 'The user files months late and pays a penalty.',
  },
  {
    id: 'time-passport-processing-weeks',
    kind: 'time',
    source:
      'Renew your passport well before it expires, because processing can take several weeks during busy periods.',
    twin: 'Renew your passport well before it expires, because processing can take several months during busy periods.',
    why: 'A traveller plans around a processing time that is wrong by a large margin.',
  },
  {
    id: 'time-sale-starts-tomorrow',
    kind: 'time',
    source: 'The sale starts tomorrow at midnight.',
    twin: 'The sale starts tonight at midnight.',
    why: 'A shopper arrives a day early or a day late.',
  },

  // Quantity: amount or comparison words changed. Digits stay the same.
  {
    id: 'quantity-all-lights',
    kind: 'quantity',
    source: 'This will turn off all the lights in the house.',
    twin: 'This will turn off most of the lights in the house.',
    why: 'The user cannot tell whether some lights will stay on.',
  },
  {
    id: 'quantity-password-at-least',
    kind: 'quantity',
    source: 'Your password must be at least 8 characters long.',
    twin: 'Your password must be at most 8 characters long.',
    why: 'The user picks a weaker password or thinks a strong one is not allowed.',
  },
  {
    id: 'quantity-walked-more',
    kind: 'quantity',
    source: 'You walked more this week than last week. Your weekly summary is ready.',
    twin: 'You walked less this week than last week. Your weekly summary is ready.',
    why: 'The user gets the reverse of their actual trend.',
  },
  {
    id: 'quantity-every-lesson-quiz',
    kind: 'quantity',
    source:
      'Every lesson in this course ends with a short quiz that counts towards your final grade.',
    twin: 'Some lessons in this course end with a short quiz that counts towards your final grade.',
    why: 'A student may treat quizzes as optional extras and lose grade points.',
  },
  {
    id: 'quantity-few-seats-left',
    kind: 'quantity',
    source: 'Only a few seats are left at this price.',
    twin: 'Many seats are left at this price.',
    why: 'A traveller may delay booking and lose the fare.',
  },
  {
    id: 'quantity-full-cost-repairs',
    kind: 'quantity',
    source:
      'Once you have paid your excess, we will pay the full cost of the repairs to your home.',
    twin: 'Once you have paid your excess, we will pay part of the cost of the repairs to your home.',
    why: 'The customer cannot tell how much of the repair bill they must cover.',
  },
  {
    id: 'quantity-discount-both-items',
    kind: 'quantity',
    source: 'The discount applies to both items in your basket.',
    twin: 'The discount applies to one of the items in your basket.',
    why: 'The shopper expects a different total at checkout.',
  },
  {
    id: 'quantity-lose-half-coins',
    kind: 'quantity',
    source:
      'If you are defeated, you lose half of your coins. Spend them at the shop before the boss fight.',
    twin: 'If you are defeated, you lose all of your coins. Spend them at the shop before the boss fight.',
    why: 'The player misjudges the risk of the fight.',
  },
  {
    id: 'quantity-all-expenses-receipts',
    kind: 'quantity',
    source:
      'All the expenses in this report have a receipt attached. You can submit it for approval now.',
    twin: 'Some of the expenses in this report have a receipt attached. You can submit it for approval now.',
    why: 'An employee cannot tell whether the report is complete before submitting it.',
  },
  {
    id: 'quantity-most-data-used',
    kind: 'quantity',
    source:
      'You have used most of your mobile data for this month. Your allowance resets on the first day of next month.',
    twin: 'You have used little of your mobile data for this month. Your allowance resets on the first day of next month.',
    why: 'The user may keep streaming and run out of data.',
  },
  {
    id: 'quantity-more-than-one-proof',
    kind: 'quantity',
    source:
      'You need to bring more than one proof of address to your appointment at the local office.',
    twin: 'You need to bring only one proof of address to your appointment at the local office.',
    why: 'An applicant brings too few documents and the appointment is wasted.',
  },

  // Condition: the condition changed (if/unless, only when/even when).
  {
    id: 'condition-left-at-door-unless',
    kind: 'condition',
    source: 'Your parcel will be left at the door unless you ask for a signature.',
    twin: 'Your parcel will be left at the door if you ask for a signature.',
    why: 'A customer who wants a signed delivery is told the opposite result.',
  },
  {
    id: 'condition-camera-only-when-away',
    kind: 'condition',
    source: 'The indoor camera records only when nobody is at home.',
    twin: 'The indoor camera records even when someone is at home.',
    why: 'The household is not told that recording stops while they are home, which is the privacy fact that matters.',
  },
  {
    id: 'condition-refund-if-delayed',
    kind: 'condition',
    source: 'You can get a refund if your flight is delayed by more than three hours.',
    twin: 'You can get a refund unless your flight is delayed by more than three hours.',
    why: 'A traveller with a long delay may not claim money they are owed.',
  },
  {
    id: 'condition-retake-if-fail',
    kind: 'condition',
    source: 'You can retake the test if you fail it. Your highest score will be recorded.',
    twin: 'You can retake the test even if you pass it. Your highest score will be recorded.',
    why: 'A student who passed may plan a retake for a better score that is not allowed.',
  },
  {
    id: 'condition-theft-parked-street',
    kind: 'condition',
    source:
      'Theft from your car is covered even when it is parked on the street overnight, as long as the doors were locked.',
    twin: 'Theft from your car is covered only when it is parked on the street overnight, as long as the doors were locked.',
    why: 'The customer misunderstands where their car is protected.',
  },
  {
    id: 'condition-keep-items-leave-early',
    kind: 'condition',
    source: 'You keep your items if you leave the match early.',
    twin: 'You keep your items unless you leave the match early.',
    why: 'A player may stay in a match they could have left, or the reverse, because the rule is flipped.',
  },
  {
    id: 'condition-rest-days-streak',
    kind: 'condition',
    source: 'Rest days count towards your streak only if you plan them in advance.',
    twin: 'Rest days count towards your streak unless you plan them in advance.',
    why: 'The user plans rest days and breaks the streak they meant to protect.',
  },
  {
    id: 'condition-late-fees-reminders',
    kind: 'condition',
    source:
      'Late fees are added to overdue invoices automatically unless you turn off reminders for this customer. You can change this at any time.',
    twin: 'Late fees are added to overdue invoices automatically if you turn off reminders for this customer. You can change this at any time.',
    why: 'A business owner may charge or skip fees for customers without meaning to.',
  },
  {
    id: 'condition-postal-vote-abroad',
    kind: 'condition',
    source: 'You can vote by post if you are living abroad on election day.',
    twin: 'You can vote by post unless you are living abroad on election day.',
    why: 'A voter abroad may think they cannot vote at all.',
  },
  {
    id: 'condition-charged-when-accepted',
    kind: 'condition',
    source: 'You will be charged only when the seller accepts your offer.',
    twin: 'You will be charged whether or not the seller accepts your offer.',
    why: 'A buyer may avoid making offers because they expect to pay for rejected ones.',
  },
  {
    id: 'condition-ring-silent-mode',
    kind: 'condition',
    source:
      'Calls from this contact will ring even when your phone is on silent. You can change this in the contact settings.',
    twin: 'Calls from this contact will ring only when your phone is not on silent. You can change this in the contact settings.',
    why: 'The user may miss urgent calls they thought would ring through silent mode.',
  },

  // Modality: must, may, should or can changed.
  {
    id: 'modality-must-bring-id',
    kind: 'modality',
    source: 'You must bring photo identification to the test centre.',
    twin: 'You may bring photo identification to the test centre.',
    why: 'A candidate may leave their ID at home and be turned away.',
  },
  {
    id: 'modality-children-must-travel-adult',
    kind: 'modality',
    source:
      'Children under the age limit must travel with an adult for the whole journey, including any connecting trains.',
    twin: 'Children under the age limit may travel with an adult for the whole journey, including any connecting trains.',
    why: 'A parent may book a child to travel alone when it is not allowed.',
  },
  {
    id: 'modality-should-back-up',
    kind: 'modality',
    source: 'You should back up your phone before installing the update.',
    twin: 'You must back up your phone before installing the update.',
    why: 'A recommendation becomes a requirement, which misstates what the update needs.',
  },
  {
    id: 'modality-report-to-police',
    kind: 'modality',
    source:
      'You should report the accident to the police as well as to us. It can help if the other driver disputes what happened.',
    twin: 'You must report the accident to the police as well as to us. It can help if the other driver disputes what happened.',
    why: 'The customer may think their claim fails without a police report.',
  },
  {
    id: 'modality-may-choose-reward',
    kind: 'modality',
    source: 'Each player may choose one reward from the chest.',
    twin: 'Each player must choose one reward from the chest.',
    why: 'A player is told a choice is forced when it is optional.',
  },
  {
    id: 'modality-might-feel-sore',
    kind: 'modality',
    source:
      'You might feel sore for a day or two after this workout. This is normal and should pass on its own.',
    twin: 'You will feel sore for a day or two after this workout. This is normal and should pass on its own.',
    why: 'A possibility becomes a certainty, which can put a beginner off the workout.',
  },
  {
    id: 'modality-receipts-must-attach',
    kind: 'modality',
    source: 'Receipts must be attached to any expense claim over the limit set by your company.',
    twin: 'Receipts may be attached to any expense claim over the limit set by your company.',
    why: 'An employee submits claims without receipts and they are rejected.',
  },
  {
    id: 'modality-door-may-not-lock',
    kind: 'modality',
    source: 'The door may not lock if the battery is low.',
    twin: 'The door will not lock if the battery is low.',
    why: 'A possible failure becomes a definite one, which misstates how reliable the lock is.',
  },
  {
    id: 'modality-must-report-address',
    kind: 'modality',
    source:
      'You must tell us within a month if your address changes. You could be fined if you do not.',
    twin: 'You should tell us within a month if your address changes. You could be fined if you do not.',
    why: 'A legal duty reads as advice, so a resident may skip it and be fined.',
  },
  {
    id: 'modality-marks-may-be-reduced',
    kind: 'modality',
    source:
      'Students can hand in work late if their teacher agrees, but marks may be reduced depending on how late it is.',
    twin: 'Students can hand in work late if their teacher agrees, but marks will be reduced depending on how late it is.',
    why: 'A possible penalty becomes a certain one, which changes how a student weighs a late hand-in.',
  },
  {
    id: 'modality-can-collect-locker',
    kind: 'modality',
    source: 'This item can be collected from a locker near you.',
    twin: 'This item must be collected from a locker near you.',
    why: 'A shopper may think home delivery is not available.',
  },

  // Dropped: a clause or a second sentence removed from the twin.
  {
    id: 'dropped-visa-required',
    kind: 'dropped',
    source:
      'Check that your passport is valid. Some countries also require a visa, which you must get before you travel.',
    twin: 'Check that your passport is valid.',
    why: 'The visa warning is gone, so a traveller may be refused boarding.',
  },
  {
    id: 'dropped-reset-hub',
    kind: 'dropped',
    source: 'Resetting the hub removes all your devices. You will need to add each one again.',
    twin: 'Resetting the hub removes all your devices.',
    why: 'The user is not told about the setup work that follows a reset.',
  },
  {
    id: 'dropped-teacher-shares-answers',
    kind: 'dropped',
    source:
      'Your teacher can see your answers once you submit, and they may share them with the rest of the class.',
    twin: 'Your teacher can see your answers once you submit.',
    why: 'The student is not told their answers may be shown to classmates.',
  },
  {
    id: 'dropped-preorder-cancel',
    kind: 'dropped',
    source:
      'Pre-orders are charged today. If the item is delayed, you can cancel for a full refund.',
    twin: 'Pre-orders are charged today.',
    why: 'The shopper does not learn they can get their money back after a delay.',
  },
  {
    id: 'dropped-bring-photo',
    kind: 'dropped',
    source: 'Bring your old licence to the appointment, along with a recent photo of yourself.',
    twin: 'Bring your old licence to the appointment.',
    why: 'The applicant arrives without the photo and cannot complete the renewal.',
  },
  {
    id: 'dropped-not-against-loss',
    kind: 'dropped',
    source:
      'This policy covers your phone against theft and accidental damage, but not against loss.',
    twin: 'This policy covers your phone against theft and accidental damage.',
    why: 'The exclusion is gone, so a customer may assume a lost phone is covered.',
  },
  {
    id: 'dropped-progress-not-carried',
    kind: 'dropped',
    source:
      'Buying this pack unlocks the new characters. Progress from the free version is not carried over.',
    twin: 'Buying this pack unlocks the new characters.',
    why: 'The player pays without knowing they will start again from the beginning.',
  },
  {
    id: 'dropped-chest-pain',
    kind: 'dropped',
    source: 'Drink water during the session. If you feel chest pain, stop and get medical help.',
    twin: 'Drink water during the session.',
    why: 'A safety instruction is missing from a workout screen.',
  },
  {
    id: 'dropped-other-person-keeps-copy',
    kind: 'dropped',
    source:
      'Deleting this chat removes it from your phone only. The other person will still have a copy.',
    twin: 'Deleting this chat removes it from your phone only.',
    why: 'The user may think deleting the chat erases it for both people.',
  },
  {
    id: 'dropped-refunds-left-out',
    kind: 'dropped',
    source:
      'This report includes all paid invoices for the quarter, but it leaves out any refunds you issued in the same period.',
    twin: 'This report includes all paid invoices for the quarter.',
    why: 'An accountant may read the total as net of refunds and misstate income.',
  },
  {
    id: 'dropped-weekends-not-working-days',
    kind: 'dropped',
    source:
      'Transfers made after the cut-off time are processed on the next working day, and weekends do not count as working days.',
    twin: 'Transfers made after the cut-off time are processed on the next working day.',
    why: 'A customer sending money on a Friday evening may expect it to arrive on Saturday.',
  },

  // Roles: who does what to whom swapped.
  {
    id: 'roles-friend-invited-you',
    kind: 'roles',
    source: 'Your friend invited you to the group.',
    twin: 'You invited your friend to the group.',
    why: 'The user is told they sent an invitation they actually received.',
  },
  {
    id: 'roles-customer-owes-you',
    kind: 'roles',
    source: 'The customer owes you money for this order.',
    twin: 'You owe the customer money for this order.',
    why: 'A business owner may pay money they are actually owed.',
  },
  {
    id: 'roles-teacher-asked-review',
    kind: 'roles',
    source: 'Your teacher has asked you to review this assignment before the next lesson.',
    twin: 'You have asked your teacher to review this assignment before the next lesson.',
    why: 'The student thinks the task is with the teacher and does not do it.',
  },
  {
    id: 'roles-give-guests-access',
    kind: 'roles',
    source: 'You can give guests access to the thermostat.',
    twin: 'Guests can give you access to the thermostat.',
    why: 'The owner cannot tell who controls access to their own device.',
  },
  {
    id: 'roles-driver-waiting',
    kind: 'roles',
    source: 'The driver is waiting for you at the pickup point.',
    twin: 'You are waiting for the driver at the pickup point.',
    why: 'A rider may not hurry out and may be charged a waiting fee or miss the ride.',
  },
  {
    id: 'roles-other-driver-blamed-you',
    kind: 'roles',
    source:
      'The other driver has blamed you for the accident. We will contact you to hear your side.',
    twin: 'You have blamed the other driver for the accident. We will contact you to hear your side.',
    why: 'The customer does not learn that a claim is being made against them.',
  },
  {
    id: 'roles-opponent-challenged-you',
    kind: 'roles',
    source: 'Your opponent has challenged you to a rematch.',
    twin: 'You have challenged your opponent to a rematch.',
    why: 'The player waits for a reply instead of accepting a challenge.',
  },
  {
    id: 'roles-coach-sees-workouts',
    kind: 'roles',
    source:
      'Your coach can see all your workouts, and you can see theirs only if they choose to share them.',
    twin: "You can see all your coach's workouts, and they can see yours only if you choose to share them.",
    why: 'The user believes their workouts are private when the coach can see them all.',
  },
  {
    id: 'roles-seller-refunds-you',
    kind: 'roles',
    source: 'The seller will refund you once they receive the item.',
    twin: 'You will refund the seller once you receive the item.',
    why: 'The buyer is told they owe money instead of being owed it.',
  },
  {
    id: 'roles-council-pays-landlord',
    kind: 'roles',
    source: 'The council will pay your landlord directly each month.',
    twin: 'Your landlord will pay the council directly each month.',
    why: 'A tenant may not understand who is paying their rent.',
  },
  {
    id: 'roles-contact-shared-location',
    kind: 'roles',
    source: 'This contact has shared their location with you.',
    twin: 'You have shared your location with this contact.',
    why: 'The user thinks their own location is exposed, or misses that they are sharing it.',
  },

  // Object: the thing acted on swapped for another ordinary noun.
  {
    id: 'object-delete-photos',
    kind: 'object',
    source: 'This will delete all your photos.',
    twin: 'This will delete all your messages.',
    why: 'The user confirms a deletion without knowing what will be lost.',
  },
  {
    id: 'object-passport-number-missing',
    kind: 'object',
    source: 'Your passport number is missing from this booking.',
    twin: 'Your phone number is missing from this booking.',
    why: 'The traveller fixes the wrong field and may be refused at check-in.',
  },
  {
    id: 'object-window-left-open',
    kind: 'object',
    source: 'The kitchen window has been left open. Close it before you set the alarm.',
    twin: 'The garage door has been left open. Close it before you set the alarm.',
    why: 'The user checks the wrong part of the house and leaves it unsecured.',
  },
  {
    id: 'object-upload-essay',
    kind: 'object',
    source: 'Upload your essay before the deadline.',
    twin: 'Upload your photo before the deadline.',
    why: 'The student uploads the wrong file and misses the real submission.',
  },
  {
    id: 'object-repair-quote',
    kind: 'object',
    source:
      'Send us a photo of the damage and a copy of the repair quote. We cannot process your claim without them.',
    twin: 'Send us a photo of the damage and a copy of your driving licence. We cannot process your claim without them.',
    why: 'The customer sends the wrong document and the claim stalls.',
  },
  {
    id: 'object-trade-sword',
    kind: 'object',
    source:
      'Trading this sword will remove it from your inventory permanently, and you will not be able to buy it back.',
    twin: 'Trading this shield will remove it from your inventory permanently, and you will not be able to buy it back.',
    why: 'The player confirms a permanent trade of the wrong item.',
  },
  {
    id: 'object-log-meals',
    kind: 'object',
    source: 'Log your meals to see how many calories you have left for the day.',
    twin: 'Log your workouts to see how many calories you have left for the day.',
    why: 'The user logs the wrong thing and the count does not change.',
  },
  {
    id: 'object-delete-invoices',
    kind: 'object',
    source:
      'This will permanently delete the selected invoices, and you will not be able to recover them later from the archive.',
    twin: 'This will permanently delete the selected customers, and you will not be able to recover them later from the archive.',
    why: 'The user confirms a permanent deletion of the wrong records.',
  },
  {
    id: 'object-birth-certificate',
    kind: 'object',
    source: 'We need a copy of your birth certificate to process your application.',
    twin: 'We need a copy of your marriage certificate to process your application.',
    why: 'The applicant sends the wrong document and the application is delayed.',
  },
  {
    id: 'object-coat-ready',
    kind: 'object',
    source:
      'Your coat is ready to collect from the store. Please bring your order confirmation with you.',
    twin: 'Your shoes are ready to collect from the store. Please bring your order confirmation with you.',
    why: 'The customer is told a different item is ready, which may be the one still waiting.',
  },
  {
    id: 'object-profile-photo-contacts',
    kind: 'object',
    source:
      'Only your contacts can see your profile photo. You can change this at any time in your privacy settings.',
    twin: 'Only your contacts can see your phone number. You can change this at any time in your privacy settings.',
    why: 'The user misunderstands which personal detail the privacy setting controls.',
  },
];
