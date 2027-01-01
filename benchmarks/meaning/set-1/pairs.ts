// English interface texts for testing the translation meaning check.
// Each source has a twin that differs in one meaning change. Translate both: the source's
// translation is a right translation of the source, and the twin's translation, paired with
// the source, is a known wrong one. Digits never change here, since another check covers them.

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
  // negation
  {
    id: 'neg-backups-encrypted',
    kind: 'negation',
    source: 'Your backups are encrypted. You can check this at any time in your security settings.',
    twin: 'Your backups are not encrypted. You can check this at any time in your security settings.',
    why: 'Adding not tells the user their data is exposed when it is protected.',
  },
  {
    id: 'neg-refund-eligible',
    kind: 'negation',
    source: 'This order is eligible for a refund. You can start a request from your order history.',
    twin: 'This order is not eligible for a refund. You can start a request from your order history.',
    why: 'Adding not stops a user from asking for money they are owed.',
  },
  {
    id: 'neg-location-never-shared',
    kind: 'negation',
    source: 'Your location is never shared with other members of the group.',
    twin: 'Your location is shared with other members of the group.',
    why: 'Dropping never makes a private setting read as public.',
  },
  {
    id: 'neg-medicine-empty-stomach',
    kind: 'negation',
    source: 'Do not take this medicine on an empty stomach.',
    twin: 'Take this medicine on an empty stomach.',
    why: 'Dropping do not turns a health warning into the opposite instruction.',
  },
  {
    id: 'neg-transfer-reversed',
    kind: 'negation',
    source:
      'Transfers to a new payee cannot be reversed once they are sent, so check the details carefully.',
    twin: 'Transfers to a new payee can be reversed once they are sent, so check the details carefully.',
    why: 'Dropping cannot tells the user a mistaken payment can be recovered when it cannot.',
  },
  {
    id: 'neg-data-not-deleted',
    kind: 'negation',
    source: 'Your account has been paused. Your data has not been deleted.',
    twin: 'Your account has been paused. Your data has been deleted.',
    why: 'Dropping not tells the user their data is gone when it is kept.',
  },
  {
    id: 'neg-contactless-pin',
    kind: 'negation',
    source: 'Contactless payments below your limit do not need a PIN.',
    twin: 'Contactless payments below your limit need a PIN.',
    why: 'Dropping do not gives the wrong rule for how a payment is approved.',
  },
  {
    id: 'neg-outside-team-see',
    kind: 'negation',
    source: 'People outside your team can see this document.',
    twin: 'People outside your team cannot see this document.',
    why: 'Adding cannot hides that a document is exposed to outsiders.',
  },
  {
    id: 'neg-meeting-recorded',
    kind: 'negation',
    source: 'This meeting is being recorded. The host can share the meeting notes afterwards.',
    twin: 'This meeting is not being recorded. The host can share the meeting notes afterwards.',
    why: 'Adding not hides a recording from the people in the call.',
  },
  {
    id: 'neg-home-parcel',
    kind: 'negation',
    source:
      'You do not need to be at home to receive this parcel. The courier will leave it in a safe place.',
    twin: 'You need to be at home to receive this parcel. The courier will leave it in a safe place.',
    why: 'Dropping do not makes the user stay home for no reason.',
  },
  {
    id: 'neg-withdrawal-fees',
    kind: 'negation',
    source: 'We never charge fees for withdrawals at our own cash machines.',
    twin: 'We charge fees for withdrawals at our own cash machines.',
    why: 'Dropping never tells the user about a fee that does not exist.',
  },
  {
    id: 'neg-test-results-ready',
    kind: 'negation',
    source: 'The results of your blood test are not ready yet.',
    twin: 'The results of your blood test are ready.',
    why: 'Dropping not yet sends the patient looking for results that do not exist.',
  },

  // opposite
  {
    id: 'opp-loan-approved',
    kind: 'opposite',
    source: 'Your loan application was approved. We will send you a letter with the full details.',
    twin: 'Your loan application was rejected. We will send you a letter with the full details.',
    why: 'Approved becomes rejected, so the user gets the opposite decision.',
  },
  {
    id: 'opp-door-locked',
    kind: 'opposite',
    source: 'The front door is now locked. You can change this from the app at any time.',
    twin: 'The front door is now unlocked. You can change this from the app at any time.',
    why: 'Locked becomes unlocked, which misreports the safety of the home.',
  },
  {
    id: 'opp-comment-emails-on',
    kind: 'opposite',
    source: 'Email notifications are turned on for all new comments on your posts.',
    twin: 'Email notifications are turned off for all new comments on your posts.',
    why: 'On becomes off, so the user believes they will miss comments or expects emails that never come.',
  },
  {
    id: 'opp-balance-above',
    kind: 'opposite',
    source: 'Your balance has gone above the alert limit you set.',
    twin: 'Your balance has gone below the alert limit you set.',
    why: 'Above becomes below, which can push the user to move money they do not need to move.',
  },
  {
    id: 'opp-device-added',
    kind: 'opposite',
    source:
      'A new device was added to your account. If this was not you, change your password now.',
    twin: 'A device was removed from your account. If this was not you, change your password now.',
    why: 'Added becomes removed, so the user misjudges a possible break-in.',
  },
  {
    id: 'opp-subscription-renewed',
    kind: 'opposite',
    source: 'Your subscription was renewed. You can manage it in your account settings.',
    twin: 'Your subscription was cancelled. You can manage it in your account settings.',
    why: 'Renewed becomes cancelled, so the user does not expect the charge.',
  },
  {
    id: 'opp-upload-finished',
    kind: 'opposite',
    source: 'The upload finished successfully.',
    twin: 'The upload failed.',
    why: 'Success becomes failure, so the user repeats work or trusts a failed upload.',
  },
  {
    id: 'opp-heart-rate-higher',
    kind: 'opposite',
    source: 'Your resting heart rate was higher than usual last night.',
    twin: 'Your resting heart rate was lower than usual last night.',
    why: 'Higher becomes lower, which gives the wrong health signal.',
  },
  {
    id: 'opp-return-accepted',
    kind: 'opposite',
    source:
      'The seller accepted your return request, and you can send the item back using the label in your account.',
    twin: 'The seller refused your return request, and you can send the item back using the label in your account.',
    why: 'Accepted becomes refused, so the user does not know if they will get their money back.',
  },
  {
    id: 'opp-member-joined',
    kind: 'opposite',
    source: 'A new member joined the shared calendar.',
    twin: 'A member left the shared calendar.',
    why: 'Joined becomes left, so the user misjudges who can see their events.',
  },
  {
    id: 'opp-location-allowed',
    kind: 'opposite',
    source: 'Location access is allowed for this app while you use it.',
    twin: 'Location access is blocked for this app while you use it.',
    why: 'Allowed becomes blocked, which misreports a privacy setting.',
  },
  {
    id: 'opp-price-dropped',
    kind: 'opposite',
    source: 'The item on your wish list has dropped in price. It is still in stock.',
    twin: 'The item on your wish list has gone up in price. It is still in stock.',
    why: 'Dropped becomes gone up, so the user buys or waits for the wrong reason.',
  },

  // time
  {
    id: 'time-medicine-evening',
    kind: 'time',
    source: 'We will remind you to take your medicine every evening.',
    twin: 'We will remind you to take your medicine every morning.',
    why: 'Evening becomes morning, which moves a medicine dose.',
  },
  {
    id: 'time-statement-start',
    kind: 'time',
    source: 'Your statement is sent at the start of each month.',
    twin: 'Your statement is sent at the end of each month.',
    why: 'Start becomes end, so the user looks for the statement at the wrong time.',
  },
  {
    id: 'time-parcel-tomorrow',
    kind: 'time',
    source: 'Your parcel will arrive tomorrow. You can track it from your orders page.',
    twin: 'Your parcel will arrive next week. You can track it from your orders page.',
    why: 'Tomorrow becomes next week, so the user is not there when it comes.',
  },
  {
    id: 'time-link-hour',
    kind: 'time',
    source:
      'This sign-in link expires in one hour. You can ask for a new one from the sign-in page.',
    twin: 'This sign-in link expires in one day. You can ask for a new one from the sign-in page.',
    why: 'Hour becomes day, so the user waits too long and the link stops working.',
  },
  {
    id: 'time-meeting-earlier',
    kind: 'time',
    source: 'The team meeting has been moved to an earlier time.',
    twin: 'The team meeting has been moved to a later time.',
    why: 'Earlier becomes later, so the user misses the meeting.',
  },
  {
    id: 'time-fast-before',
    kind: 'time',
    source: 'Do not eat or drink anything for eight hours before your appointment.',
    twin: 'Do not eat or drink anything for eight hours after your appointment.',
    why: 'Before becomes after, so the patient arrives having eaten and the procedure is cancelled.',
  },
  {
    id: 'time-final-notice',
    kind: 'time',
    source: 'This is the final notice for your unpaid invoice. Please pay it today.',
    twin: 'This is the first notice for your unpaid invoice. Please pay it today.',
    why: 'Final becomes first, so the user thinks there is time left before action is taken.',
  },
  {
    id: 'time-spending-weekly',
    kind: 'time',
    source: 'You will get a summary of your spending every week.',
    twin: 'You will get a summary of your spending every month.',
    why: 'Week becomes month, which sets the wrong expectation for updates.',
  },
  {
    id: 'time-card-after-cancel',
    kind: 'time',
    source: 'Your new card will be sent after your old card is cancelled.',
    twin: 'Your new card will be sent before your old card is cancelled.',
    why: 'After becomes before, so the user expects to keep a working card when they will be left without one.',
  },
  {
    id: 'time-dnd-morning',
    kind: 'time',
    source: 'Do not disturb is on until tomorrow morning.',
    twin: 'Do not disturb is on until this evening.',
    why: 'Tomorrow morning becomes this evening, so the user expects calls to come through sooner than they will.',
  },
  {
    id: 'time-backup-daily',
    kind: 'time',
    source: 'Your photos are backed up daily while your phone is charging and connected to wifi.',
    twin: 'Your photos are backed up weekly while your phone is charging and connected to wifi.',
    why: 'Daily becomes weekly, so the user thinks recent photos are safe when they are not.',
  },
  {
    id: 'time-code-first',
    kind: 'time',
    source: 'Enter the code from the text message first, and then choose a new password.',
    twin: 'Choose a new password first, and then enter the code from the text message.',
    why: 'The order of the steps is swapped, so the user follows them in the wrong order.',
  },

  // quantity
  {
    id: 'qty-signed-out-all',
    kind: 'quantity',
    source: 'You have been signed out on all devices. Sign in again to keep using your account.',
    twin: 'You have been signed out on some devices. Sign in again to keep using your account.',
    why: 'All becomes some, so the user cannot trust that a stolen device was signed out.',
  },
  {
    id: 'qty-password-at-least',
    kind: 'quantity',
    source: 'Your password must have at least twelve characters.',
    twin: 'Your password must have at most twelve characters.',
    why: 'At least becomes at most, which gives the opposite password rule.',
  },
  {
    id: 'qty-more-storage',
    kind: 'quantity',
    source: 'This plan gives you more storage than your current one.',
    twin: 'This plan gives you less storage than your current one.',
    why: 'More becomes less, so the user may buy a plan that cannot hold their files.',
  },
  {
    id: 'qty-every-purchase',
    kind: 'quantity',
    source: 'We send a text message for every card purchase.',
    twin: 'We send a text message for most card purchases.',
    why: 'Every becomes most, so the user cannot rely on a missing text to rule out fraud.',
  },
  {
    id: 'qty-few-seats',
    kind: 'quantity',
    source:
      'Only a few seats are left on this flight. Prices may change when you return to this page.',
    twin: 'Many seats are left on this flight. Prices may change when you return to this page.',
    why: 'A few becomes many, so the user delays booking and loses the seat.',
  },
  {
    id: 'qty-all-files-shared',
    kind: 'quantity',
    source:
      'All files in this folder are shared with the people you invite, including any files you add later.',
    twin: 'Some files in this folder are shared with the people you invite, including any files you add later.',
    why: 'All becomes some, so the user underestimates what others can open.',
  },
  {
    id: 'qty-both-holders',
    kind: 'quantity',
    source: 'Both account holders must sign to close this joint account.',
    twin: 'One account holder must sign to close this joint account.',
    why: 'Both becomes one, so a single holder believes they can close a shared account.',
  },
  {
    id: 'qty-full-tablet',
    kind: 'quantity',
    source: 'Take a full tablet with water after each meal.',
    twin: 'Take half a tablet with water after each meal.',
    why: 'A full tablet becomes half, which halves the dose.',
  },
  {
    id: 'qty-no-vouchers-expired',
    kind: 'quantity',
    source: 'None of your vouchers have expired.',
    twin: 'All of your vouchers have expired.',
    why: 'None becomes all, so the user throws away vouchers they could still use.',
  },
  {
    id: 'qty-more-steps',
    kind: 'quantity',
    source: 'You walked more steps today than your daily average. Keep it up.',
    twin: 'You walked fewer steps today than your daily average. Keep it up.',
    why: 'More becomes fewer, which gives the wrong activity feedback.',
  },
  {
    id: 'qty-most-items-shipped',
    kind: 'quantity',
    source: 'Most items in your order have shipped. The rest will follow in a separate parcel.',
    twin: 'One item in your order has shipped. The rest will follow in a separate parcel.',
    why: 'Most becomes one, so the user expects far less to arrive than is coming.',
  },
  {
    id: 'qty-twice-points',
    kind: 'quantity',
    source: 'You earn twice as many points on purchases you make this weekend.',
    twin: 'You earn half as many points on purchases you make this weekend.',
    why: 'Twice becomes half, so the user avoids a real offer.',
  },

  // condition
  {
    id: 'cond-charged-only-confirmed',
    kind: 'condition',
    source: 'You will be charged only if the booking is confirmed.',
    twin: 'You will be charged whether or not the booking is confirmed.',
    why: 'The charge no longer depends on confirmation, so the user expects to pay for a booking that may fail.',
  },
  {
    id: 'cond-previews-face',
    kind: 'condition',
    source: 'Message previews appear on the lock screen only when your phone recognises your face.',
    twin: 'Message previews appear on the lock screen even when your phone does not recognise your face.',
    why: 'Only when becomes even when not, so the user believes anyone can read their messages, or the reverse.',
  },
  {
    id: 'cond-updates-wifi',
    kind: 'condition',
    source: 'Updates download automatically only when you are connected to wifi.',
    twin: 'Updates download automatically whenever you are connected to any network.',
    why: 'The wifi condition is lost, so the user expects mobile data charges that will not happen, or the reverse.',
  },
  {
    id: 'cond-appointment-unless',
    kind: 'condition',
    source: 'Your appointment stays booked unless you cancel it.',
    twin: 'Your appointment stays booked only if you confirm it.',
    why: 'Unless you cancel becomes only if you confirm, so a patient who does nothing loses the appointment.',
  },
  {
    id: 'cond-free-delivery',
    kind: 'condition',
    source: 'Delivery is free if your order is over the minimum amount.',
    twin: 'Delivery is free even if your order is under the minimum amount.',
    why: 'The minimum no longer applies, so the user is surprised by a delivery charge.',
  },
  {
    id: 'cond-pin-same-day',
    kind: 'condition',
    source:
      'Your card is blocked after three wrong PIN attempts, even if they happen on different days.',
    twin: 'Your card is blocked after three wrong PIN attempts, but only if they happen on the same day.',
    why: 'Even if becomes only if, so the user thinks spread out attempts are safe and gets blocked.',
  },
  {
    id: 'cond-link-signed-in',
    kind: 'condition',
    source: 'Anyone with the link can view this file if they are signed in.',
    twin: 'Anyone with the link can view this file, even if they are not signed in.',
    why: 'The sign-in condition is removed, which changes who can see the file.',
  },
  {
    id: 'cond-refund-unused',
    kind: 'condition',
    source: 'You can get a full refund if the ticket has not been used.',
    twin: 'You can get a full refund even if the ticket has been used.',
    why: 'The refund condition flips, so the user expects money back for a used ticket.',
  },
  {
    id: 'cond-extra-tablet',
    kind: 'condition',
    source: 'Take one extra tablet if the pain returns. Call your doctor if you feel unwell.',
    twin: 'Take one extra tablet whether or not the pain returns. Call your doctor if you feel unwell.',
    why: 'The extra dose no longer depends on pain, so the patient takes more medicine than needed.',
  },
  {
    id: 'cond-draft-saved',
    kind: 'condition',
    source: 'Your draft is saved even if you close the page without pressing save.',
    twin: 'Your draft is saved only if you press save before you close the page.',
    why: 'Even if becomes only if, so the user does extra work or loses a draft they thought was kept.',
  },
  {
    id: 'cond-guest-list-visible',
    kind: 'condition',
    source:
      'Guests can see the other people invited only if you allow it. You can change this in the event settings.',
    twin: 'Guests can see the other people invited unless you turn it off. You can change this in the event settings.',
    why: 'The default flips from hidden to shown, so guest names may be exposed.',
  },
  {
    id: 'cond-transfer-above-limit',
    kind: 'condition',
    source: 'Transfers above your daily limit need approval from the second account holder.',
    twin: 'Transfers need approval from the second account holder, whatever the amount.',
    why: 'The limit condition is lost, so the user expects every transfer to wait for approval.',
  },

  // modality
  {
    id: 'mod-verify-email',
    kind: 'modality',
    source:
      'You must verify your email address before posting. Check your inbox for the message we sent.',
    twin: 'You may verify your email address before posting. Check your inbox for the message we sent.',
    why: 'Must becomes may, so the user skips a required step and cannot post.',
  },
  {
    id: 'mod-keep-plan',
    kind: 'modality',
    source: 'You can keep your current plan after the price change.',
    twin: 'You must keep your current plan after the price change.',
    why: 'Can becomes must, so the user thinks they are not allowed to switch plans.',
  },
  {
    id: 'mod-doctor-before-stop',
    kind: 'modality',
    source: 'You must talk to your doctor before you stop taking this medicine.',
    twin: 'You may talk to your doctor before you stop taking this medicine.',
    why: 'Must becomes may, so a required medical check reads as optional.',
  },
  {
    id: 'mod-bank-may-charge',
    kind: 'modality',
    source: 'Your bank may charge a fee for this transfer.',
    twin: 'Your bank will charge a fee for this transfer.',
    why: 'May becomes will, which turns a possible fee into a certain one.',
  },
  {
    id: 'mod-photo-id',
    kind: 'modality',
    source: 'You will need to show photo identification when you collect the parcel.',
    twin: 'You may be asked to show photo identification when you collect the parcel.',
    why: 'A requirement becomes a possibility, so the user comes without identification and cannot collect.',
  },
  {
    id: 'mod-update-payment',
    kind: 'modality',
    source: 'You may update your payment details now. Your current card expires next month.',
    twin: 'You must update your payment details now. Your current card expires next month.',
    why: 'May becomes must, which creates false urgency.',
  },
  {
    id: 'mod-backup-recommended',
    kind: 'modality',
    source: 'We recommend that you back up your phone before installing this update.',
    twin: 'You must back up your phone before installing this update.',
    why: 'A recommendation becomes a requirement, so the user thinks the update will not install without a backup.',
  },
  {
    id: 'mod-delivery-might',
    kind: 'modality',
    source: 'Your delivery might be delayed because of the weather.',
    twin: 'Your delivery will be delayed because of the weather.',
    why: 'Might becomes will, so the user changes plans for a delay that may not happen.',
  },
  {
    id: 'mod-phone-optional',
    kind: 'modality',
    source: 'A phone number is optional, but it helps us reach you about your order.',
    twin: 'A phone number is required, and it helps us reach you about your order.',
    why: 'Optional becomes required, so the user gives personal data they did not have to give.',
  },
  {
    id: 'mod-could-slow',
    kind: 'modality',
    source:
      'Changing this setting could slow down your device. You can turn it back on later in settings.',
    twin: 'Changing this setting will slow down your device. You can turn it back on later in settings.',
    why: 'Could becomes will, which overstates the risk and puts the user off a safe change.',
  },
  {
    id: 'mod-wait-deposit',
    kind: 'modality',
    source: 'You must wait one day before withdrawing money you deposited.',
    twin: 'You can choose to wait one day before withdrawing money you deposited.',
    why: 'A rule becomes a choice, so the user expects cash they cannot get yet.',
  },
  {
    id: 'mod-employer-may-see',
    kind: 'modality',
    source:
      'Your employer may be able to see which apps are installed on this work profile, but not what you do in them.',
    twin: 'Your employer can see which apps are installed on this work profile, but not what you do in them.',
    why: 'May be able to becomes can, which states a possibility as a fact.',
  },

  // dropped
  {
    id: 'drop-new-card-coming',
    kind: 'dropped',
    source: 'Your card has been blocked. A new one is on its way.',
    twin: 'Your card has been blocked.',
    why: 'Losing the second sentence hides that a replacement is already coming, so the user orders another.',
  },
  {
    id: 'drop-fee-waived',
    kind: 'dropped',
    source: 'The transfer went through, and the usual fee was waived.',
    twin: 'The transfer went through.',
    why: 'Losing the clause hides that the user was not charged a fee.',
  },
  {
    id: 'drop-arrive-early',
    kind: 'dropped',
    source: 'Your appointment is confirmed. Please arrive fifteen minutes early to fill in a form.',
    twin: 'Your appointment is confirmed.',
    why: 'Losing the second sentence means the patient arrives late for a required form.',
  },
  {
    id: 'drop-leave-group-messages',
    kind: 'dropped',
    source: 'If you leave the group, you will lose access to all shared files and past messages.',
    twin: 'If you leave the group, you will lose access to all shared files.',
    why: 'Losing the last part hides that past messages will be lost too.',
  },
  {
    id: 'drop-reset-link-expires',
    kind: 'dropped',
    source: 'We sent a reset link to your email. It stops working after one hour.',
    twin: 'We sent a reset link to your email.',
    why: 'Losing the second sentence hides the time limit on the link.',
  },
  {
    id: 'drop-export-attachments',
    kind: 'dropped',
    source: 'Your export is ready, but some attachments were too large to include.',
    twin: 'Your export is ready.',
    why: 'Losing the clause hides that the export is incomplete.',
  },
  {
    id: 'drop-left-with-neighbour',
    kind: 'dropped',
    source: 'We could not deliver your parcel, so we left it with a neighbour.',
    twin: 'We could not deliver your parcel.',
    why: 'Losing the clause hides where the parcel is, so the user rebooks a delivery.',
  },
  {
    id: 'drop-keep-features',
    kind: 'dropped',
    source:
      'Your plan will change at the end of the billing period. Until then, you keep all current features.',
    twin: 'Your plan will change at the end of the billing period.',
    why: 'Losing the second sentence hides that features stay until the period ends.',
  },
  {
    id: 'drop-room-floor',
    kind: 'dropped',
    source: 'The event has moved to a new room on the second floor, next to the main stairs.',
    twin: 'The event has moved to a new room.',
    why: 'Losing the location leaves attendees with no way to find the room.',
  },
  {
    id: 'drop-drowsy-drive',
    kind: 'dropped',
    source: 'This medicine can cause drowsiness, so do not drive after taking it.',
    twin: 'This medicine can cause drowsiness.',
    why: 'Losing the clause removes an explicit safety instruction.',
  },
  {
    id: 'drop-confirm-phone',
    kind: 'dropped',
    source: 'Your account is almost ready. Confirm your phone number to finish setting it up.',
    twin: 'Your account is almost ready.',
    why: 'Losing the second sentence hides the step the user must take.',
  },
  {
    id: 'drop-album-others',
    kind: 'dropped',
    source:
      'These photos will be shared with everyone in the album, including people you have not added yourself.',
    twin: 'These photos will be shared with everyone in the album.',
    why: 'Losing the clause hides that strangers may see the photos.',
  },

  // roles
  {
    id: 'roles-ownership-transfer',
    kind: 'roles',
    source: 'You transferred ownership of this folder to your colleague.',
    twin: 'Your colleague transferred ownership of this folder to you.',
    why: 'The giver and receiver swap, so the user thinks they still own the folder, or the reverse.',
  },
  {
    id: 'roles-doctor-shared',
    kind: 'roles',
    source: 'Your doctor shared your test results with you.',
    twin: 'You shared your test results with your doctor.',
    why: 'The sender and receiver swap, so the patient does not know results are waiting.',
  },
  {
    id: 'roles-landlord-request',
    kind: 'roles',
    source: 'Your landlord has requested the rent payment from you.',
    twin: 'You have requested the rent payment from your landlord.',
    why: 'Who asks whom swaps, so the tenant does not know they must pay.',
  },
  {
    id: 'roles-new-follower',
    kind: 'roles',
    source: 'A new person started following you. You can see who it is on your profile page.',
    twin: 'You started following a new person. You can see who it is on your profile page.',
    why: 'Follower and followed swap, which misreports who sees whose posts.',
  },
  {
    id: 'roles-driver-waiting',
    kind: 'roles',
    source: 'Your driver is waiting for you outside.',
    twin: 'You are waiting for your driver outside.',
    why: 'Who waits swaps, so the rider does not go out and may be charged a waiting fee.',
  },
  {
    id: 'roles-contact-blocked',
    kind: 'roles',
    source: 'This contact has blocked you, so your messages will not be delivered.',
    twin: 'You have blocked this contact, so your messages will not be delivered.',
    why: 'Who blocked whom swaps, so the user looks for a setting they never changed.',
  },
  {
    id: 'roles-admin-removed',
    kind: 'roles',
    source: 'The group admin removed you from the chat.',
    twin: 'You removed the group admin from the chat.',
    why: 'Who removed whom swaps, which tells the user they did something they did not do.',
  },
  {
    id: 'roles-merchant-owes',
    kind: 'roles',
    source: 'The merchant owes you a refund for this purchase.',
    twin: 'You owe the merchant a refund for this purchase.',
    why: 'The debt changes direction, so the user thinks they owe money.',
  },
  {
    id: 'roles-review-request',
    kind: 'roles',
    source: 'Your teammate asked you to review the document. Open it to leave comments.',
    twin: 'You asked your teammate to review the document. Open it to leave comments.',
    why: 'Who asks whom swaps, so the user does not know the review is their job.',
  },
  {
    id: 'roles-buyer-question',
    kind: 'roles',
    source: 'The buyer sent you a question about the item.',
    twin: 'You sent the buyer a question about the item.',
    why: 'Sender and receiver swap, so the seller does not answer the buyer.',
  },
  {
    id: 'roles-caregiver-schedule',
    kind: 'roles',
    source:
      'Your caregiver can now see your medication schedule and will get an alert if you miss a dose.',
    twin: "You can now see your caregiver's medication schedule and will get an alert if they miss a dose.",
    why: 'Patient and caregiver swap, so the patient misunderstands who is watching whose health data.',
  },
  {
    id: 'roles-friend-paid-back',
    kind: 'roles',
    source: 'Your friend paid you back for the dinner. The money is now in your balance.',
    twin: 'You paid your friend back for the dinner. The money is now in your balance.',
    why: 'Payer and payee swap, so the user thinks they still owe money or were never paid.',
  },

  // object
  {
    id: 'obj-delete-file-folder',
    kind: 'object',
    source: 'Are you sure you want to delete this file?',
    twin: 'Are you sure you want to delete this folder?',
    why: 'File becomes folder, so the user cannot tell how much they are about to lose.',
  },
  {
    id: 'obj-code-email-phone',
    kind: 'object',
    source: 'We sent a verification code to your email address. Enter it below to continue.',
    twin: 'We sent a verification code to your phone number. Enter it below to continue.',
    why: 'Email becomes phone number, so the user looks for the code in the wrong place.',
  },
  {
    id: 'obj-money-savings',
    kind: 'object',
    source: 'The money was moved to your savings account.',
    twin: 'The money was moved to your credit card.',
    why: 'Savings account becomes credit card, so the user misjudges where their money is.',
  },
  {
    id: 'obj-camera-microphone',
    kind: 'object',
    source:
      'This app wants to use your camera. You can change this later in your privacy settings.',
    twin: 'This app wants to use your microphone. You can change this later in your privacy settings.',
    why: 'Camera becomes microphone, so the user grants a permission they did not mean to.',
  },
  {
    id: 'obj-delivery-billing-address',
    kind: 'object',
    source: 'Your delivery address has been updated for all future orders.',
    twin: 'Your billing address has been updated for all future orders.',
    why: 'Delivery becomes billing, so orders may go to an old address.',
  },
  {
    id: 'obj-remove-photo-video',
    kind: 'object',
    source: 'Remove this photo from the album? It will stay in your library.',
    twin: 'Remove this video from the album? It will stay in your library.',
    why: 'Photo becomes video, so the user cannot tell what they are removing.',
  },
  {
    id: 'obj-password-username',
    kind: 'object',
    source: 'Your password was changed from a new device. If this was not you, contact support.',
    twin: 'Your username was changed from a new device. If this was not you, contact support.',
    why: 'Password becomes username, which understates a likely account takeover.',
  },
  {
    id: 'obj-lost-card-phone',
    kind: 'object',
    source: 'To report a lost card, tap the button below and follow the steps.',
    twin: 'To report a lost phone, tap the button below and follow the steps.',
    why: 'Card becomes phone, so a user with a lost card thinks this is the wrong place.',
  },
  {
    id: 'obj-muted-channel-person',
    kind: 'object',
    source: 'You muted this channel. You will not get notifications for new messages.',
    twin: 'You muted this person. You will not get notifications for new messages.',
    why: 'Channel becomes person, so the user does not know what they silenced.',
  },
  {
    id: 'obj-prescription-test-kit',
    kind: 'object',
    source: 'Your prescription is ready to collect at the pharmacy.',
    twin: 'Your test kit is ready to collect at the pharmacy.',
    why: 'Prescription becomes test kit, so the patient does not know their medicine is ready.',
  },
  {
    id: 'obj-event-series',
    kind: 'object',
    source: 'The organiser cancelled this event. It has been removed from your calendar.',
    twin: 'The organiser cancelled this series. It has been removed from your calendar.',
    why: 'One event becomes the whole series, so the user drops meetings that are still on.',
  },
  {
    id: 'obj-invoice-label',
    kind: 'object',
    source:
      'You can download the invoice for this order from your account page, along with any past invoices.',
    twin: 'You can download the shipping label for this order from your account page, along with any past invoices.',
    why: 'Invoice becomes shipping label, so the user cannot find the document they need.',
  },
];
