// 雲端連線的單一持有者，呼叫端不必先檢查有沒有連上：
// 帳目的變更會先進待送清單（outbox.js），其他設定沒連上時直接略過。
import { queueDeletion, queueEntries } from './outbox.js';

let client = null;

export const connectCloud = newClient => {
  client = newClient;
};

export const cloud = {
  get connected() { return client !== null; },
  get signedIn() { return Boolean(client?.user); },
  addEntry(entry) {
    queueEntries([entry]);
    client?.add(entry);
  },
  addEntries(entries) {
    queueEntries(entries);
    client?.addMany(entries);
  },
  deleteEntry(id) {
    queueDeletion(id);
    client?.del(id);
  },
  /** 重送待送清單裡的變更 */
  resend(changes) {
    for (const [id, entry] of changes) {
      if (entry) client?.add(entry);
      else client?.del(id);
    }
  },
  saveCategories: categories => client?.saveCats(categories),
  saveProfile: profile => client?.saveProfile(profile),
  saveCover: image => client?.saveCover(image),
  signInWithGoogle: () => client.google(),
  signIn: (email, password) => client.emailIn(email, password),
  signUp: (email, password) => client.emailUp(email, password),
  resetPassword: email => client.reset(email),
  signOut: () => client.out()
};
