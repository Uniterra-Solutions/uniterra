/**
 * The sentences a person reads when a remote machine does not work.
 *
 * This file is the ONLY place those sentences are written. The CLI prints them
 * and the desktop renders them, both from here, so they are identical by
 * construction rather than by two teams comparing notes. A second copy would
 * drift the first time one side is edited, and the promise is that a person
 * sees the same words whichever way they came in.
 *
 * Each entry carries the same four facts, because a sentence on its own is not
 * enough to act on:
 *
 *   reason    the stable name an agent branches on
 *   sentence  the words a person reads, built from their machine's facts
 *   hint      what the person can do next
 *   nextStep  the same action as a short imperative, for a prompt or a button
 *
 * The vocabulary rule (REQ-A-C-2) applies here and is checked by
 * `scripts/check-user-messages.mjs`: these sentences name no internal noun.
 * That is why they say "the list of machines" rather than naming the file, and
 * "this machine" rather than naming where the product keeps its things.
 */

/**
 * One failure as a person meets it.
 * @typedef {{
 *   reason: string,
 *   sentence: (facts: Record<string, unknown>) => string,
 *   hint: (facts: Record<string, unknown>) => string,
 *   nextStep: string,
 * }} RemoteFailure
 */

/**
 * A fact as a readable piece of a sentence, with a blank when it is missing so
 * a sentence never reads "… rejected the key ()."
 * @param value - the fact.
 * @param fallback - what to say when the fact is absent.
 * @returns the text.
 */
function fact(value, fallback) {
  if (typeof value === 'string' && value.trim() !== '') return value;
  if (typeof value === 'number') return String(value);
  return fallback;
}

/** The ten failures, in the order the requirement lists them. */
export const REMOTE_FAILURES = {
  'host-unreachable': {
    reason: 'host-unreachable',
    sentence: (facts) =>
      `連不到 ${fact(facts.host, '那台機器')}。請確認那台機器開著、而且在同一個網路裡。`,
    hint: () => '確認主機與網路',
    nextStep: '確認主機與網路',
  },
  'auth-rejected': {
    // What the far machine actually tells us: the same answer for a wrong user
    // name and for a key it will not accept. OpenSSH does this on purpose, so
    // that an answer cannot be used to find out which user names exist. Saying
    // which one it is would be a guess, and a guess sends the person to fix
    // something that may not be wrong.
    reason: 'auth-rejected',
    sentence: (facts) =>
      `${fact(facts.host, '那台機器')} 沒有接受這次連線。這台機器分不出是使用者名稱不對，還是這把 key 不被接受——你登入後檢查這兩件事就好。`,
    hint: () => '檢查使用者名稱與授權的 key',
    nextStep: '檢查使用者名稱與授權的 key',
  },
  'passphrase-required': {
    reason: 'passphrase-required',
    sentence: () => '這把 key 需要密碼短語。',
    hint: () => '輸入',
    nextStep: '輸入密碼短語',
  },
  'passphrase-invalid': {
    reason: 'passphrase-invalid',
    sentence: () => '密碼短語不正確。',
    hint: () => '重輸',
    nextStep: '重新輸入密碼短語',
  },
  'password-rejected': {
    reason: 'password-rejected',
    sentence: () => '密碼不正確。',
    hint: () => '重輸',
    nextStep: '重新輸入密碼',
  },
  'remote-not-installed': {
    reason: 'remote-not-installed',
    sentence: (facts) =>
      `連上了 ${fact(facts.host, '那台機器')}，但那台機器上沒有安裝 uniterra。要怎麼裝，我可以說明。`,
    hint: () => '到那台機器安裝（產品不會自動安裝）',
    nextStep: '到那台機器安裝 uniterra',
  },
  'remote-backend-down': {
    reason: 'remote-backend-down',
    sentence: (facts) =>
      `連上了 ${fact(facts.host, '那台機器')}，但那台機器上的 uniterra 後端沒在跑。我可以在那台機器上啟動它（會用到你的 SSH 連線）。`,
    hint: () => '授權後啟動',
    nextStep: '在那台機器上啟動 uniterra',
  },
  'remote-cli-failed': {
    reason: 'remote-cli-failed',
    sentence: (facts) =>
      `連上了 ${fact(facts.host, '那台機器')}，但那台機器上的 uniterra 指令跑不起來。請在那台機器上手動執行 uniterra start。`,
    hint: () => '手動執行',
    nextStep: '在那台機器上手動執行 uniterra start',
  },
  'schema-incompatible': {
    reason: 'schema-incompatible',
    sentence: () => '那台機器的版本與這台不相容，請先更新其中一台。',
    hint: () => '更新其中一台',
    nextStep: '更新其中一台',
  },
  'connection-failed': {
    // A failure this product cannot name the cause of. It must not pretend the
    // other machine was unreachable: the machine may be fine and the cause may
    // be on this side (a key file that is not there, a key that cannot be
    // read). Telling the truth here — "it did not work, and why is not clear" —
    // is what keeps the next step honest.
    reason: 'connection-failed',
    sentence: (facts) =>
      `連到 ${fact(facts.host, '那台機器')} 的時候出了狀況，但這個版本說不出確切的原因。那台機器本身可能是好的。`,
    hint: () => '確認這台機器上的 key 檔還在、而且可以讀取，然後再試一次',
    nextStep: '確認 key 檔可以讀取，然後再試一次',
  },
  'credential-store-failed': {
    // The machine is in the list, but the secret meant to be remembered is not
    // in the store. Saying "remembered" here would make every later connection
    // ask again with no explanation, so the half that did work is said
    // separately and this sentence says only what did not.
    reason: 'credential-store-failed',
    sentence: (facts) =>
      `${fact(facts.name, '那台機器')} 已經加進清單，但密碼或密碼短語沒有存進系統的鑰匙圈，所以下次連線還是會問你。`,
    hint: () => '到系統的鑰匙圈或密碼管理程式確認它允許儲存，或直接再連一次',
    nextStep: '確認系統允許儲存，或再連一次',
  },
  'credential-delete-failed': {
    // The machine left the list, but its stored secret did not. Saying "removed"
    // and meaning both halves is the failure this sentence exists to prevent:
    // a person who is told a password is gone will not go and delete it.
    reason: 'credential-delete-failed',
    sentence: (facts) =>
      `${fact(facts.name, '那台機器')} 已經從清單裡移除了，可是存在系統裡的密碼或密碼短語沒有刪掉，那個祕密還在。`,
    hint: () => '到系統的鑰匙圈或密碼管理程式裡手動刪掉它',
    nextStep: '到系統的鑰匙圈裡手動刪掉它',
  },
  'host-key-not-recorded': {
    // The machine answered, and this product could not keep the key it answered
    // with. Said as what did happen rather than as a connection that failed: the
    // connection worked, and what is missing is the memory of which machine it
    // was. Connecting anyway would make every attempt a first contact.
    reason: 'host-key-not-recorded',
    sentence: (facts) =>
      `我連上了 ${fact(facts.name, '那台機器')}，可是沒辦法記下它的金鑰指紋，所以這次不算連上。`,
    hint: () => '確認那個目錄可以寫入，然後再試一次',
    nextStep: '確認目錄可寫入後重試',
  },
};

/**
 * The states that do not stop a connection, and so are not failures.
 *
 * N1 is a warning the connection continues through. N2 is the fixed local port
 * being held by something else: a failure, but not one of the ten, and the one
 * whose reason an agent is most likely to act on.
 */
export const REMOTE_NOTICES = {
  'version-differs': {
    reason: 'version-differs',
    sentence: (facts) =>
      `那台是 ${fact(facts.remote, '另一個版本')}，這台是 ${fact(facts.local, '這個版本')}。可能會有不一致。`,
    hint: () => '可以先繼續連線',
    nextStep: '繼續連線',
  },
  'local-port-in-use': {
    reason: 'local-port-in-use',
    sentence: (facts) =>
      `這台機器上有一個別的程式正在用連線埠 ${fact(facts.port, '這個埠')}，所以我沒辦法建立到 ${fact(facts.name, '那台機器')} 的連線。你可以在遠端設定裡換一個埠，或者先關掉那個程式。`,
    hint: (facts) => `換一個埠，或先關掉正在用埠 ${fact(facts.port, '這個埠')} 的程式`,
    nextStep: '換一個埠，或先關掉那個程式',
  },
  'remote-port-mismatch': {
    reason: 'remote-port-mismatch',
    sentence: (facts) =>
      `那台機器實際上用到連線埠 ${fact(facts.actual, '另一個埠')}，而不是設定裡的 ${fact(facts.expected, '這個埠')}。這是設定不一致，不是連線失敗。`,
    hint: () => '更正那台機器的埠設定',
    nextStep: '更正埠設定',
  },
  'remote-plugin-missing': {
    reason: 'remote-plugin-missing',
    sentence: () => '這個安裝沒有遠端連線的功能，所以現在無法管理或連上其他機器。',
    hint: () => '安裝遠端連線功能後再試',
    nextStep: '安裝遠端連線功能',
  },
  'settings-unreadable': {
    reason: 'settings-unreadable',
    sentence: () =>
      '讀不到遠端連線的設定，所以我無法告訴你連到了哪一台機器。原本的設定檔還在，沒有被刪除或改寫。',
    hint: () => '檢查設定檔是否完整，或把它移開後重新建立',
    nextStep: '檢查設定檔',
  },
  // The four below are the command's own refusals. They are not connection
  // failures, and reporting them as one would send the person to fix a machine
  // when the command's arguments are what to fix.
  'not-found': {
    reason: 'not-found',
    sentence: (facts) => `清單裡沒有叫 ${fact(facts.name, '這個名字')} 的機器。`,
    hint: (facts) =>
      facts.available === undefined || facts.available === ''
        ? '用 `uniterra remote list` 看清單'
        : `清單裡有：${String(facts.available)}`,
    nextStep: '看機器清單',
  },
  'already-added': {
    reason: 'already-added',
    sentence: (facts) => `清單裡已經有一台叫 ${fact(facts.name, '這個名字')} 的機器了。`,
    hint: () => '換一個名字，或用 `uniterra remote edit` 改那一台',
    nextStep: '換一個名字',
  },
  'argument-missing': {
    reason: 'argument-missing',
    sentence: () => '這個指令少了必要的參數，所以我沒辦法照著做。',
    hint: () => '用 `uniterra help remote` 看這個指令要哪些參數',
    nextStep: '看指令用法',
  },
  'write-failed': {
    reason: 'write-failed',
    sentence: () => '我沒辦法把這次的改動存下來，所以清單沒有變。原本的設定還留著。',
    hint: () => '確認那個目錄可以寫入，然後再試一次',
    nextStep: '確認目錄可寫入',
  },
};

/**
 * Every reason this feature can report, failures first.
 *
 * @returns the reasons.
 */
export function remoteReasons() {
  return [...Object.keys(REMOTE_FAILURES), ...Object.keys(REMOTE_NOTICES)];
}

/**
 * The words a person reads for a reason.
 *
 * An unknown reason is still turned into a sentence rather than thrown: a
 * failure that reaches a person must never be replaced by a stack trace, and
 * the reason it carried is shown so an agent can still report it.
 *
 * @param reason - the reason name.
 * @param facts - the machine's facts, for the sentence's blanks.
 * @returns the sentence, hint and next step.
 */
export function remoteSentence(reason, facts = {}) {
  const entry = REMOTE_FAILURES[reason] ?? REMOTE_NOTICES[reason];
  if (entry === undefined) {
    return {
      reason,
      sentence: `出了狀況，但這個版本說不出是哪一種（${fact(reason, '原因未知')}）。`,
      hint: '換一個版本或查看記錄',
      nextStep: '換一個版本或查看記錄',
    };
  }
  return {
    reason: entry.reason,
    sentence: entry.sentence(facts),
    hint: entry.hint(facts),
    nextStep: entry.nextStep,
  };
}

/**
 * The line a person reads when a connection drops mid-session.
 *
 * Kept here with the rest, because it is the same promise: the words are the
 * product's, written once.
 *
 * @param facts - the machine's facts.
 * @returns the sentence and the two actions.
 */
export function remoteDroppedSentence(facts = {}) {
  return {
    sentence: `與 ${fact(facts.name, '那台機器')} 的連線中斷了。你的工作還在那台機器上。`,
    actions: ['重新連線', '切回本機'],
  };
}

/**
 * The line shown while an automatic retry is in progress.
 * @param attempt - which retry this is, counting from one.
 * @returns the sentence.
 */
export function remoteRetrySentence(attempt) {
  return `正在重試（第 ${String(attempt)} 次）`;
}
