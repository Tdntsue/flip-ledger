// 雲端連線的單一持有者。還沒連上時所有寫入都直接略過，呼叫端不必先檢查。
let client = null;

export const connectCloud = newClient => {
  client = newClient;
};

export const cloud = {
  get connected() { return client !== null; },
  get signedIn() { return Boolean(client?.user); },
  addEntry: entry => client?.add(entry),
  addEntries: entries => client?.addMany(entries),
  deleteEntry: id => client?.del(id),
  saveCategories: categories => client?.saveCats(categories),
  saveProfile: profile => client?.saveProfile(profile),
  saveCover: image => client?.saveCover(image),
  signInWithGoogle: () => client.google(),
  signIn: (email, password) => client.emailIn(email, password),
  signUp: (email, password) => client.emailUp(email, password),
  resetPassword: email => client.reset(email),
  signOut: () => client.out()
};
