/**
 * Domain shapes (JSDoc mirrors of the master blueprint Appendix A tables).
 * JavaScript-only project: these typedefs document the exact API shapes.
 */

/**
 * @typedef {Object} Branch
 * @property {string} id @property {string} nameBn @property {string} nameEn @property {string} districtBn
 *
 * @typedef {Object} User
 * @property {string} id @property {'officer'|'manager'} role @property {string} nameBn @property {string} nameEn
 * @property {string[]} centreIds @property {string} deviceId
 *
 * @typedef {Object} Centre
 * @property {string} id @property {string} numberBn @property {string} nameBn @property {number} weekday 0=Sunday
 * @property {string} meetingTime 'HH:MM' @property {string} officerId @property {boolean} floodProne
 *
 * @typedef {Object} Borrower
 * @property {string} id @property {number} memberNo @property {string} centreId
 * @property {string} nameBn @property {string} nameEn @property {string} guardianBn @property {string} guardianEn
 * @property {'feature'|'smart'|'none'} phoneType @property {'sms'|'voice'|'both'} messagePref
 * @property {string} phoneMasked @property {string} phoneLast4 @property {string} passbookCode
 * @property {string} passbookToken @property {string} memberSince
 * @property {string} historyPattern 12 letters, oldest first @property {number|null} shortAmount
 * @property {number} savingsWeekly @property {number} startWeeksAgo
 *
 * @typedef {Object} Loan
 * @property {string} id @property {string} borrowerId @property {number} principal
 * @property {number} serviceChargeRate @property {number} weeks @property {string} firstDueDate
 *
 * @typedef {Object} Schedule
 * @property {number} principal @property {number} serviceCharge @property {number} totalPayable
 * @property {number} weeklyInstalment @property {number} finalInstalment @property {number} weeks
 * @property {string} firstDueDate
 *
 * @typedef {Object} LedgerEvent
 * @property {string} id @property {string} clientTxId
 * @property {'instalment_payment'|'short_payment'|'missed_marker'|'savings_deposit'|'correction_offset'|'advance_payment'} type
 * @property {string} borrowerId @property {string} loanId @property {string} centreId @property {string} officerId
 * @property {number} week @property {number} amount @property {string} recordedAt @property {string|null} receivedAt
 * @property {string} source @property {string} note @property {string|null} parentId @property {boolean} reversed
 *
 * @typedef {Object} SyncQueueItem
 * @property {string} id @property {string} clientTxId @property {LedgerEvent} event
 * @property {'saved'|'syncing'|'synced'|'conflict'|'discarded'} state
 * @property {string} createdAt @property {string|null} resultNote
 *
 * @typedef {Object} SyncConflict
 * @property {string} id @property {string} borrowerId @property {string} loanId @property {number} week
 * @property {string} committedEventId @property {LedgerEvent} committedEvent @property {string} incomingQueueItemId
 * @property {LedgerEvent} incomingEvent @property {'open'|'resolved'} status
 * @property {null|'keep_committed'|'accept_incoming'|'keep_both'} decision @property {string} note
 *
 * @typedef {Object} EntryGuardFlag
 * @property {string} id @property {'rule'|'model'} layer @property {string} rule
 * @property {string|null} eventId @property {string} borrowerId @property {string} officerId @property {string} centreId
 * @property {number} week @property {number} amount @property {string} reasonBn @property {string} reasonEn
 * @property {'open'|'dismissed'|'corrected'} status @property {string} note
 *
 * @typedef {Object} RiskScore
 * @property {string} borrowerId @property {number} probability @property {'support'|'watch'|'regular'} band
 * @property {string[]} reasonsBn @property {string[]} reasonsEn @property {Object<string,number>} contributions
 */
export const DOMAIN_TYPES_VERSION = 1;
