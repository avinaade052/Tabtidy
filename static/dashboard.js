const authView = document.querySelector('#auth-view');
const dashboardView = document.querySelector('#dashboard-view');
const authForm = document.querySelector('#auth-form');
const linkForm = document.querySelector('#link-form');
const accountForm = document.querySelector('#account-form');
const linkList = document.querySelector('#link-list');
const status = document.querySelector('#status');
const count = document.querySelector('#count');
const search = document.querySelector('#search');
const TOKEN_KEY = 'tabtidy.dashboard.token';
let token = localStorage.getItem(TOKEN_KEY);
let searchTimer;

function showStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle('error', isError);
}

function setLoggedIn(loggedIn) {
  authView.hidden = loggedIn;
  dashboardView.hidden = !loggedIn;
}

async function request(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body) headers.set('Content-Type', 'application/json');
  const response = await fetch(path, { ...options, headers });
  if (response.status === 204) return null;

  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
  return result;
}

function makeInput(labelText, value, name, type = 'text', maxLength = 500) {
  const label = document.createElement('label');
  label.textContent = labelText;
  const input = document.createElement(type === 'textarea' ? 'textarea' : 'input');
  if (type !== 'textarea') input.type = type;
  input.value = value || '';
  input.name = name;
  input.maxLength = maxLength;
  return [label, input];
}

function renderLinks(links) {
  linkList.replaceChildren();
  count.textContent = `${links.length} ${links.length === 1 ? 'link' : 'links'}`;
  if (!links.length) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = 'No links found. Add one above or save a page with the TabTidy extension.';
    linkList.append(empty);
    return;
  }

  for (const link of links) {
    const card = document.createElement('article');
    card.className = 'link-card';
    const heading = document.createElement('h3');
    const anchor = document.createElement('a');
    anchor.href = link.url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.textContent = link.name;
    heading.append(anchor);
    card.append(heading);

    const url = document.createElement('p');
    url.className = 'link-url muted';
    url.textContent = link.url;
    card.append(url);

    const purpose = document.createElement('p');
    purpose.className = 'purpose';
    purpose.textContent = link.use_case || 'No purpose added';
    card.append(purpose);

    const collection = document.createElement('p');
    collection.className = 'collection';
    collection.textContent = `Collection: ${link.collection}`;
    card.append(collection);

    const actions = document.createElement('div');
    actions.className = 'card-actions';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.textContent = 'Edit';
    actions.append(edit);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'danger';
    remove.textContent = 'Delete';
    actions.append(remove);
    card.append(actions);

    const editForm = document.createElement('form');
    editForm.className = 'edit-form';
    editForm.hidden = true;
    const fields = [
      ...makeInput('Name', link.name, 'name', 'text', 200),
      ...makeInput('URL', link.url, 'url', 'url', 2000),
      ...makeInput('Purpose', link.use_case, 'use_case', 'textarea', 500),
      ...makeInput('Collection', link.collection, 'collection', 'text', 80)
    ];
    editForm.append(...fields);
    const save = document.createElement('button');
    save.type = 'submit';
    save.textContent = 'Save changes';
    editForm.append(save);
    card.append(editForm);
    linkList.append(card);

    edit.addEventListener('click', () => {
      editForm.hidden = !editForm.hidden;
    });
    remove.addEventListener('click', async () => {
      if (!window.confirm(`Delete "${link.name}"?`)) return;
      try {
        await request(`/api/links/${link.id}`, { method: 'DELETE' });
        showStatus('Link deleted.');
        await loadLinks();
      } catch (error) {
        showStatus(error.message, true);
      }
    });
    editForm.addEventListener('submit', async event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(editForm));
      try {
        await request(`/api/links/${link.id}`, {
          method: 'PATCH',
          body: JSON.stringify(data)
        });
        showStatus('Link and purpose updated.');
        await loadLinks();
      } catch (error) {
        showStatus(error.message, true);
      }
    });
  }
}

async function loadLinks() {
  const query = encodeURIComponent(search.value.trim());
  const links = await request(`/api/links${query ? `?q=${query}` : ''}`);
  renderLinks(links);
}

async function loadAccount() {
  const account = await request('/api/me');
  document.querySelector('#account-email').textContent = account.email;
}

authForm.addEventListener('submit', async event => {
  event.preventDefault();
  const mode = event.submitter.dataset.mode;
  const button = event.submitter;
  button.disabled = true;
  showStatus(mode === 'register' ? 'Creating account…' : 'Logging in…');
  try {
    const result = await request(`/api/${mode === 'register' ? 'register' : 'login'}`, {
      method: 'POST',
      body: JSON.stringify({
        email: document.querySelector('#email').value,
        password: document.querySelector('#password').value
      })
    });
    token = result.token;
    localStorage.setItem(TOKEN_KEY, token);
    document.querySelector('#password').value = '';
    setLoggedIn(true);
    await Promise.all([loadLinks(), loadAccount()]);
    showStatus('Signed in.');
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    button.disabled = false;
  }
});

accountForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = accountForm.querySelector('button[type="submit"]');
  const currentPassword = document.querySelector('#current-password');
  const newEmail = document.querySelector('#new-email');
  const newPassword = document.querySelector('#new-password');
  const updates = { current_password: currentPassword.value };
  if (newEmail.value.trim()) updates.email = newEmail.value.trim();
  if (newPassword.value) updates.new_password = newPassword.value;
  if (!updates.email && !updates.new_password) {
    showStatus('Enter a new email or password to update.', true);
    return;
  }

  button.disabled = true;
  showStatus('Updating account…');
  try {
    const account = await request('/api/me', {
      method: 'PATCH',
      body: JSON.stringify(updates)
    });
    document.querySelector('#account-email').textContent = account.email;
    accountForm.reset();
    showStatus('Account updated.');
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    button.disabled = false;
  }
});

linkForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = linkForm.querySelector('button[type="submit"]');
  button.disabled = true;
  showStatus('Saving link…');
  try {
    await request('/api/links', {
      method: 'POST',
      body: JSON.stringify({
        url: document.querySelector('#link-url').value.trim(),
        name: document.querySelector('#link-name').value.trim(),
        use_case: document.querySelector('#link-purpose').value.trim(),
        collection: document.querySelector('#link-collection').value.trim() || 'Inbox'
      })
    });
    document.querySelector('#link-purpose').value = '';
    await loadLinks();
    showStatus('Link and purpose saved.');
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#logout').addEventListener('click', () => {
  localStorage.removeItem(TOKEN_KEY);
  token = null;
  setLoggedIn(false);
  showStatus('Logged out.');
});

search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    loadLinks().catch(error => showStatus(error.message, true));
  }, 200);
});

if (token) {
  setLoggedIn(true);
  Promise.all([loadLinks(), loadAccount()]).catch(error => {
    localStorage.removeItem(TOKEN_KEY);
    token = null;
    setLoggedIn(false);
    showStatus(error.message, true);
  });
} else {
  setLoggedIn(false);
  showStatus('Log in or create an account to see your links.');
}
