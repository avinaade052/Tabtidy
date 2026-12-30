const DEFAULT_API_BASE = 'http://127.0.0.1:5000';

let chain = Promise.resolve();
const locked = fn => (chain = chain.then(fn, fn));

async function flush() {
  const { queue = [], rejected = [], token, apiBase = DEFAULT_API_BASE } =
    await chrome.storage.local.get(['queue', 'rejected', 'token', 'apiBase']);
  const bad = [];
  let error = null;
  if (!token) return { error: 'auth', bad };

  while (queue.length && !error) {
    try {
      const res = await fetch(`${apiBase}/api/links`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          url: queue[0].url,
          name: queue[0].name || queue[0].title || queue[0].url,
          use_case: queue[0].use_case || '',
          collection: queue[0].collection || 'Inbox'
        }),
        signal: AbortSignal.timeout(25000)
      });
      const html = (res.headers.get('content-type') || '').includes('text/html');
      if (res.status === 401 || res.status === 403 || res.redirected) error = 'auth';
      else if (res.status === 409 || (res.ok && !html)) queue.shift();
      else if (res.status === 400 || res.status === 422) {
        const link = queue.shift();
        bad.push(link.url);
        rejected.push(link);
      } else error = `error ${res.status}`;
    } catch {
      error = 'server not reachable';
    }
    await chrome.storage.local.set({ queue, rejected });
  }
  return { error, bad };
}

function save(url, name, useCase = '', collection = 'Inbox') {
  return locked(async () => {
    if (!/^https?:\/\//i.test(url || '')) return 'That is not a web link';
    const { queue = [] } = await chrome.storage.local.get('queue');
    const link = { url, name: name || url, use_case: useCase, collection };
    const existing = queue.find(l => l.url === url);
    if (existing) Object.assign(existing, link);
    else queue.push(link);
    await chrome.storage.local.set({ queue });
    const { error, bad } = await flush();
    if (bad.includes(url)) return 'The server rejected this link';
    if (error === 'auth') return 'Log in to TabTidy. Link is queued';
    if (error) return `Queued, will retry (${error})`;
    return 'Saved';
  });
}

const notify = (tabId, toast) => chrome.tabs.sendMessage(tabId, { toast }).catch(() => {});
const retry = () => chrome.alarms.create('retry', { periodInMinutes: 1 });

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'save', title: 'Save to TabTidy', contexts: ['page', 'link'] });
  retry();
});
chrome.runtime.onStartup.addListener(retry);
chrome.alarms.onAlarm.addListener(() => locked(flush));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.token || changes.apiBase)) locked(flush);
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const url = info.linkUrl || info.pageUrl;
  notify(tab.id, await save(url, info.linkUrl ? info.selectionText : tab.title));
});
chrome.commands.onCommand.addListener(async (_, tab) => notify(tab.id, await save(tab.url, tab.title)));
chrome.runtime.onMessage.addListener((m, _, reply) => {
  if (m.type === 'addLink') save(m.url, m.name, m.use_case, m.collection).then(reply);
  else save(m.url, m.title).then(reply);
  return true;
});
