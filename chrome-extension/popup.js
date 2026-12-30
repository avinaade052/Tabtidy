const LOCAL_API = 'http://127.0.0.1:5000';
const server = document.querySelector('#server');
const form = document.querySelector('#auth-form');
const signedIn = document.querySelector('#signed-in');
const linkForm = document.querySelector('#link-form');
const logout = document.querySelector('#logout');
const status = document.querySelector('#status');
const linkList = document.querySelector('#link-list');

async function updateView() {
  const { token, apiBase = LOCAL_API } =
    await chrome.storage.local.get(['token', 'apiBase']);
  server.value = apiBase;
  form.hidden = Boolean(token);
  signedIn.hidden = !token;
  status.textContent = token
    ? 'You are logged in. New saves will sync to the selected backend.'
    : 'Log in or create an account to sync saved links.';
  if (token) await loadLinks(token, apiBase);
}

async function loadLinks(token, apiBase) {
  const response = await fetch(`${apiBase}/api/links`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const links = await response.json();
  if (!response.ok) throw new Error(links.error || `Could not load links (${response.status})`);

  linkList.replaceChildren();
  if (!links.length) {
    const empty = document.createElement('li');
    empty.textContent = 'No links saved yet.';
    linkList.append(empty);
    return;
  }
  for (const link of links.slice(0, 10)) {
    const item = document.createElement('li');
    const anchor = document.createElement('a');
    anchor.href = link.url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.textContent = link.name;
    item.append(anchor);

    const purpose = document.createElement('span');
    purpose.className = 'purpose';
    purpose.textContent = link.use_case || 'No purpose added';
    item.append(purpose);

    const collection = document.createElement('span');
    collection.className = 'collection';
    collection.textContent = link.collection;
    item.append(collection);
    linkList.append(item);
  }
}

server.addEventListener('change', async () => {
  await chrome.storage.local.remove(['token', 'isAdmin']);
  await chrome.storage.local.set({ apiBase: server.value });
  await updateView();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const mode = event.submitter.dataset.mode;
  const button = event.submitter;
  button.disabled = true;
  status.textContent = mode === 'register' ? 'Creating account…' : 'Logging in…';

  try {
    const response = await fetch(`${server.value}/api/${mode === 'register' ? 'register' : 'login'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: document.querySelector('#email').value,
        password: document.querySelector('#password').value
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
    if (!result.token) throw new Error('The server response did not contain a login token');

    await chrome.storage.local.set({
      token: result.token,
      isAdmin: Boolean(result.is_admin),
      apiBase: server.value
    });
    document.querySelector('#password').value = '';
    await updateView();
    status.textContent = 'Logged in. Queued links will now sync.';
  } catch (error) {
    status.textContent = error instanceof TypeError
      ? 'Could not reach the backend. Check that it is running and the selected server is correct.'
      : error.message;
  } finally {
    button.disabled = false;
  }
});

logout.addEventListener('click', async () => {
  await chrome.storage.local.remove(['token', 'isAdmin']);
  await updateView();
});

linkForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = linkForm.querySelector('button[type="submit"]');
  button.disabled = true;
  status.textContent = 'Saving link…';
  try {
    const result = await chrome.runtime.sendMessage({
      type: 'addLink',
      url: document.querySelector('#link-url').value.trim(),
      name: document.querySelector('#link-name').value.trim(),
      use_case: document.querySelector('#link-purpose').value.trim(),
      collection: document.querySelector('#link-collection').value.trim() || 'Inbox'
    });
    status.textContent = result;
    if (result === 'Saved') {
      document.querySelector('#link-purpose').value = '';
      await updateView();
    }
  } catch (error) {
    status.textContent = `Could not save link: ${error.message}`;
  } finally {
    button.disabled = false;
  }
});

chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
  if (tab && /^https?:\/\//i.test(tab.url || '')) {
    document.querySelector('#link-url').value = tab.url;
    document.querySelector('#link-name').value = tab.title || tab.url;
  }
}).catch(error => {
  status.textContent = `Could not read the current tab: ${error.message}`;
});

updateView().catch(error => {
  status.textContent = `Could not load extension settings: ${error.message}`;
});
