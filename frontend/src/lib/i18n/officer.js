// Officer-screen dictionary (bn + en). Screens use t('officer.<key>').
// Merged over the base bn/en officer.* keys by src/lib/i18n/index.js —
// only NEW keys live here; existing base keys are reused as-is.
// bn values reproduce the original screen literals exactly, so Bangla mode
// is unchanged; en values are natural, sentence-case English.
export default {
  bn: {
    officer: {
      /* Shared chrome (Today, SyncScreen, OfficerLayout) */
      networkToast: 'নেটওয়ার্ক অবস্থা ডিরেক্টর প্যানেল থেকে বদলানো যায়; অফলাইনে কাজ ফোনে সংরক্ষিত থাকে।',

      /* Today (/officer) */
      noMeetingToday: 'আজ কোনো কেন্দ্রের সভা নেই।',
      draftAwaitingApproval: 'খসড়া — আপনার অনুমোদনের অপেক্ষায়',
      viewPlan: 'পরিকল্পনা দেখুন',
      planIntro: 'AI সহায়ক আজকের সফরের পরিকল্পনা তৈরি করবে — আপনি অনুমোদন করলে তবেই ব্যবহার হবে।',
      cashIntro: 'দিনের নগদ টাকা মিলিয়ে দেখুন — অফলাইনেও কাজ করে।',
      cashOpenNow: 'সন্ধ্যা ৬টা — এখন খোলা',

      /* Pre-written plan summaries, keyed by plan variant (Today + PlanScreen).
         bn text is the scripted fixture content from mock/scripts/visit-plans.json. */
      planSummaryA: 'কেন্দ্র ০১ (সকাল ৮:০০) তারপর কেন্দ্র ০২ (সকাল ১০:৩০); ৫ জন অগ্রাধিকার সদস্য।',
      planSummaryB: 'কেন্দ্র ০১ তারপর ০২; করিমাকে আগে রাখা হয়েছে যাতে আংশিক বাকি দ্রুত মেলে।',
      planSummaryC: 'বন্যা সতর্কতা: কেন্দ্র ০২ আগে; সেখানকার সব সদস্যের খোঁজখবর নিন।',

      /* Collection grid (/officer/centre/:centreId) */
      planBadge: 'প্ল্যান',
      viewEntries: 'এন্ট্রি দেখুন',
      recordedToast: '{{name}} — {{label}} {{amount}} জমা হয়েছে',
      arrearsLine: '{{name}}: বকেয়া {{amount}}।',
      takeWithArrears: 'বকেয়াসহ নিন',
      undoTooLate: 'এন্ট্রি পাঠানো শুরু হয়ে গেছে — বকেয়াসহ নতুন এন্ট্রি করা যায়নি',
      missedToast: '{{name}} — দেয়নি চিহ্নিত',
      centreNotFound: 'কেন্দ্রটি পাওয়া যায়নি।',
      noMatch: 'কাউকে পাওয়া যায়নি',
      noMatchBody: 'খোঁজার শব্দ বদলে দেখুন, অথবা ফিল্টার বন্ধ করুন।',

      /* Amount classification kinds (classifyAmount in domain/ledger):
         CollectionGrid toasts, KeypadSheet, VoiceConfirmation badges. */
      class_missed: 'দেয়নি',
      class_short: 'আংশিক',
      class_full: 'সম্পূর্ণ',
      class_catchup: 'বকেয়াসহ',
      class_advance: 'অগ্রিম',
      class_blocked: 'সীমার বাইরে',
      blockAdvance: 'এক সপ্তাহের বেশি অগ্রিম নেওয়া যায় না',

      /* Keypad + savings sheets */
      amountTitle: '{{name}} — পরিমাণ',
      totalCollectable: 'মোট নেওয়া যাবে',
      needsConfirm: ' — নিশ্চিত করতে হবে',
      otherAmount: 'অন্য পরিমাণ',
      savingsAmount: 'সঞ্চয়ের পরিমাণ',
      confirmMissedQuestion: '{{name}} — দেয়নি হিসেবে চিহ্নিত করবেন?',
      confirmAdvanceQuestion: 'অগ্রিম জমা {{amount}} — নিশ্চিত করবেন?',
      timingHint: 'সময় মাপা হচ্ছে: প্রথম স্পর্শ থেকে নিশ্চিত করা পর্যন্ত (ডেমো KPI)।',
      savingsRecorded: '{{name}} — {{amount}} সঞ্চয় জমা হয়েছে',
      savingsHint: 'সঞ্চয় ঋণের হিসাব বদলায় না — আলাদা এন্ট্রি হিসেবে জমা হয়।',

      /* Borrower entries sheet */
      todaysEntries: 'আজকের এন্ট্রি',
      todaysEntriesTitle: '{{name}} — আজকের এন্ট্রি',
      noEntriesToday: 'আজকের এন্ট্রি নেই',
      noEntriesTodayBody: 'এই সদস্যের জন্য আজ ফোনে কোনো এন্ট্রি সংরক্ষিত নেই।',
      undoHint: 'বাতিল শুধু ফোনে সংরক্ষিত অবস্থায় সম্ভব; পাঠানো হয়ে গেলে ম্যানেজার সংশোধন করবেন।',

      /* Ledger entry types (officer.type_<event type>) */
      type_instalment_payment: 'কিস্তি',
      type_short_payment: 'আংশিক',
      type_missed_marker: 'দেয়নি',
      type_advance_payment: 'অগ্রিম',
      type_savings_deposit: 'সঞ্চয়',
      type_correction_offset: 'সংশোধন',

      /* Voice entry card */
      sayPrompt: 'বলুন:',
      typeSample: 'নমুনা বাক্য লিখুন…',
      submit: 'জমা দিন',

      /* Voice confirmation modal */
      confirmTitle: 'ভয়েস এন্ট্রি নিশ্চিত করুন',
      confirmIntro: 'সংরক্ষণ না করলে কোনো এন্ট্রি কিউতে যাবে না। প্রতিটি কার্ড যাচাই করে নিন।',
      change: 'বদলান',
      choose: 'বেছে নিন',
      willMarkMissed: 'দেয়নি হিসেবে চিহ্নিত হবে',
      advanceConfirmHint: 'অগ্রিম জমা — নিশ্চিত করে সংরক্ষণ করুন',
      fullStatedShort: 'পুরো দেওয়ার কথা বলা হয়েছে, কিন্তু কিস্তি {{due}} — আংশিক হিসেবে জমা হবে',
      remainingMatched: 'বাকি {{amount}} — হিসাব মিলেছে ✓',
      remainingMismatch: 'বাকি বলা হয়েছে {{stated}}, হিসাবে থাকে {{actual}} — মেলেনি',

      /* Sync screen (/officer/sync) */
      syncEmptyTitle: 'আজ কোনো এন্ট্রি নেই',
      syncEmptyBody: 'সংগ্রহ গ্রিড থেকে এন্ট্রি করলে এখানে দেখা যাবে।',
      noVoiceWaiting: 'কোনো ভয়েস ক্লিপ অপেক্ষায় নেই।',
      awaitingConfirmation: 'নিশ্চিত করার অপেক্ষায়',
      cashRecords: 'ক্যাশ রেকর্ড',
      noCashWaiting: 'কোনো ক্যাশ রেকর্ড পাঠানোর অপেক্ষায় নেই।',
      expectedLine: 'প্রত্যাশিত {{amount}}',

      /* Cash match (/officer/cash) */
      cashSavedToast: 'ক্যাশ রেকর্ড ফোনে সংরক্ষিত — সিঙ্কের পর সার্ভারে যাবে',
      cashSub: 'দিনের নগদ টাকা গুনে মিলিয়ে দেখুন — অফলাইনেও কাজ করে',
      expectedPhone: 'প্রত্যাশিত (ফোনের হিসাব)',
      coinsLabel: 'খুচরা (কয়েন ও ছোট নোট)',
      reconcileTitle: 'আজকের এন্ট্রি — মিলিয়ে দেখুন',
      noCashEntries: 'আজ কোনো নগদ এন্ট্রি নেই।',
      addPayment: 'একটি জমা যোগ করুন',
      savedCashRecords: 'সংরক্ষিত ক্যাশ রেকর্ড',

      /* Visit plan (/officer/plan) */
      planStepData: 'তথ্য সংগ্রহ',
      planStepDraft: 'পরিকল্পনা তৈরি',
      planStepVerify: 'যাচাই',
      planStepAwait: 'আপনার অনুমোদনের অপেক্ষায়',
      generatingPlan: 'পরিকল্পনা তৈরি হচ্ছে…',
      planIntroEdit: 'AI সহায়ক আজকের সফরের পরিকল্পনা দেবে — আপনি সম্পাদনা ও অনুমোদন করলে তবেই ব্যবহার হবে।',
      planNeedsInternet: 'আজকের পরিকল্পনা তৈরিতে ইন্টারনেট লাগবে। সংগ্রহ গ্রিড অফলাইনেও চলবে।',
      draftBadge: 'খসড়া — অনুমোদনের অপেক্ষায়',
      centreOrder: 'কেন্দ্রের ক্রম',
      simulatedWarning: 'সিমুলেটেড সতর্কতা',
      priorityMembers: 'অগ্রাধিকার সদস্য',
      actionLabel: 'কাজ',
      moveUp: 'উপরে নিন',
      moveDown: 'নিচে নিন',
      removeItem: 'বাদ দিন',
      addMember: 'সদস্য যোগ করুন',
      chooseMember: 'সদস্য বেছে নিন',
      add: 'যোগ করুন',
      offlinePlanHint: 'অফলাইনে পরিকল্পনা দেখা ও অনুমোদন করা যায়; নতুন করে তৈরিতে ইন্টারনেট লাগবে।',
      networkExplain: 'নেটওয়ার্ক অবস্থা ডিরেক্টর প্যানেল থেকে বদলানো যায়; অফলাইনে কাজ ফোনে সংরক্ষিত থাকে।',

      /* Plan action labels (officer.action_<action id>) */
      action_collect: 'সংগ্রহ করুন',
      action_home_visit: 'বাড়িতে যান',
      action_reminder: 'মনে করিয়ে দিন',
      action_talk_manager: 'ম্যানেজারের সাথে কথা',
      action_welfare: 'খোঁজখবর নিন',

      /* Plan item reasons: the repo/fixtures store these as Bangla reasonBn
         data; PlanScreen maps the known strings to these keys at display time. */
      reasonFlood: 'বন্যায় খোঁজখবর নিন',
      reasonAdded: 'নিজে যোগ করা হয়েছে',
      reasonArrearsHome: 'টানা বকেয়া — বাড়িতে গিয়ে খোঁজ নিন',
      reasonPartialReminder: 'আংশিক জমার বাকিটা মনে করিয়ে দিন',
      reasonConflictManager: 'দ্বন্দ্বের বিষয়টি ম্যানেজারকে জানান',
      reasonRegularTap: 'নিয়মিত সদস্য — এক ট্যাপে সংগ্রহ',
      reasonKorimaFirst: 'আগে করিমা: বাকি ২০০ টাকা আদায়ের সুযোগ',
      reasonAmenaBranch: 'আমেনার বাড়িতে যাওয়ার আগে শাখায় খবর দিন',
      reasonRegularQuick: 'নিয়মিত সদস্য — দ্রুত সংগ্রহ',
      reasonSalmaConflict: 'সালমার দ্বন্দ্ব: ম্যানেজারের সিদ্ধান্ত লাগবে',
    },
  },
  en: {
    officer: {
      /* Shared chrome (Today, SyncScreen, OfficerLayout) */
      networkToast: 'Network mode can be changed from the Director panel; offline work stays saved on the phone.',

      /* Today (/officer) */
      noMeetingToday: 'No centre meetings today.',
      draftAwaitingApproval: 'Draft — awaiting your approval',
      viewPlan: 'View plan',
      planIntro: "The AI assistant will draft today's visit plan — it is used only after you approve it.",
      cashIntro: "Match the day's cash — works offline too.",
      cashOpenNow: '6 PM — open now',

      /* Pre-written plan summaries, keyed by plan variant (Today + PlanScreen) */
      planSummaryA: 'Centre 01 (8:00 AM) then Centre 02 (10:30 AM); 5 priority members.',
      planSummaryB: 'Centre 01 then 02; Korima goes first so her partial balance is cleared quickly.',
      planSummaryC: 'Flood warning: Centre 02 first; check on every member there.',

      /* Collection grid (/officer/centre/:centreId) */
      planBadge: 'Plan',
      viewEntries: 'View entries',
      recordedToast: '{{name}} — {{label}} {{amount}} recorded',
      arrearsLine: '{{name}}: {{amount}} in arrears.',
      takeWithArrears: 'Include arrears',
      undoTooLate: 'The entry has started syncing — could not re-record it with arrears',
      missedToast: '{{name}} — marked missed',
      centreNotFound: 'Centre not found.',
      noMatch: 'No one found',
      noMatchBody: 'Try a different search term, or turn off the filter.',

      /* Amount classification kinds */
      class_missed: 'Missed',
      class_short: 'Partial',
      class_full: 'Full',
      class_catchup: 'With arrears',
      class_advance: 'Advance',
      class_blocked: 'Out of range',
      blockAdvance: 'Cannot take more than one week in advance',

      /* Keypad + savings sheets */
      amountTitle: '{{name}} — amount',
      totalCollectable: 'Total collectable',
      needsConfirm: ' — confirmation needed',
      otherAmount: 'Other amount',
      savingsAmount: 'Savings amount',
      confirmMissedQuestion: 'Mark {{name}} as missed?',
      confirmAdvanceQuestion: 'Advance payment {{amount}} — confirm?',
      timingHint: 'Timing is measured from first touch to confirm (demo KPI).',
      savingsRecorded: '{{name}} — {{amount}} savings recorded',
      savingsHint: 'Savings do not change the loan balance — they are recorded as a separate entry.',

      /* Borrower entries sheet */
      todaysEntries: "Today's entries",
      todaysEntriesTitle: "{{name}} — today's entries",
      noEntriesToday: 'No entries today',
      noEntriesTodayBody: 'No entries are saved on the phone for this member today.',
      undoHint: 'Undo works only while the entry is saved on the phone; once sent, the manager makes corrections.',

      /* Ledger entry types (officer.type_<event type>) */
      type_instalment_payment: 'Instalment',
      type_short_payment: 'Partial',
      type_missed_marker: 'Missed',
      type_advance_payment: 'Advance',
      type_savings_deposit: 'Savings',
      type_correction_offset: 'Correction',

      /* Voice entry card */
      sayPrompt: 'Say:',
      typeSample: 'Type a sample sentence…',
      submit: 'Submit',

      /* Voice confirmation modal */
      confirmTitle: 'Confirm voice entry',
      confirmIntro: 'Nothing enters the queue until you save. Check each card.',
      change: 'Change',
      choose: 'Choose',
      willMarkMissed: 'Will be marked missed',
      advanceConfirmHint: 'Advance payment — confirm before saving',
      fullStatedShort: 'Said to pay in full, but the instalment is {{due}} — will be recorded as partial',
      remainingMatched: 'Remaining {{amount}} — matches ✓',
      remainingMismatch: 'Said remaining {{stated}}, but the account shows {{actual}} — does not match',

      /* Sync screen (/officer/sync) */
      syncEmptyTitle: 'No entries today',
      syncEmptyBody: 'Entries made from the collection grid will appear here.',
      noVoiceWaiting: 'No voice clips waiting.',
      awaitingConfirmation: 'Awaiting confirmation',
      cashRecords: 'Cash records',
      noCashWaiting: 'No cash records waiting to send.',
      expectedLine: 'Expected {{amount}}',

      /* Cash match (/officer/cash) */
      cashSavedToast: 'Cash record saved on the phone — will reach the server after sync',
      cashSub: "Count and match the day's cash — works offline too",
      expectedPhone: 'Expected (phone view)',
      coinsLabel: 'Change (coins and small notes)',
      reconcileTitle: "Today's entries — reconcile",
      noCashEntries: 'No cash entries today.',
      addPayment: 'Add a payment',
      savedCashRecords: 'Saved cash records',

      /* Visit plan (/officer/plan) */
      planStepData: 'Collecting data',
      planStepDraft: 'Drafting the plan',
      planStepVerify: 'Verifying',
      planStepAwait: 'Awaiting your approval',
      generatingPlan: 'Generating the plan…',
      planIntroEdit: "The AI assistant will suggest today's visit plan — it is used only after you edit and approve it.",
      planNeedsInternet: "Generating today's plan needs internet. The collection grid works offline.",
      draftBadge: 'Draft — awaiting approval',
      centreOrder: 'Centre order',
      simulatedWarning: 'Simulated warning',
      priorityMembers: 'Priority members',
      actionLabel: 'Action',
      moveUp: 'Move up',
      moveDown: 'Move down',
      removeItem: 'Remove',
      addMember: 'Add a member',
      chooseMember: 'Choose a member',
      add: 'Add',
      offlinePlanHint: 'You can view and approve the plan offline; regenerating needs internet.',
      networkExplain: 'Network mode is controlled from the Director panel; offline work stays saved on the phone.',

      /* Plan action labels (officer.action_<action id>) */
      action_collect: 'Collect',
      action_home_visit: 'Home visit',
      action_reminder: 'Send reminder',
      action_talk_manager: 'Talk to manager',
      action_welfare: 'Welfare check',

      /* Plan item reasons (display-time translation of Bangla reasonBn data) */
      reasonFlood: 'Flood: welfare check',
      reasonAdded: 'Added by you',
      reasonArrearsHome: 'Repeated arrears — visit her home',
      reasonPartialReminder: 'Remind her of the remaining partial balance',
      reasonConflictManager: 'Tell the manager about the conflict',
      reasonRegularTap: 'Regular member — collect in one tap',
      reasonKorimaFirst: 'Korima first: chance to collect the remaining 200 taka',
      reasonAmenaBranch: "Inform the branch before visiting Amena's home",
      reasonRegularQuick: 'Regular member — quick collection',
      reasonSalmaConflict: "Salma's conflict: the manager must decide",
    },
  },
};
