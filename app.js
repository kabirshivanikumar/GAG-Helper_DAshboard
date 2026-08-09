(() => {
  const state = {
    authRequired: false,
    guilds: [],
    activeGuildId: null,
    channels: [],
    roles: [],
    tab: 'welcome',
  };

  const $ = sel => document.querySelector(sel);
  const $$ = sel => document.querySelectorAll(sel);

  // ── Fetch helper ────────────────────────────────────────────────────────
  // API_BASE points at your bot's URL — set it once in config.js.
  const API_BASE = (window.API_BASE || '').replace(/\/+$/, '');

  async function api(path, opts = {}) {
    const res = await fetch(API_BASE + '/api' + path, {
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include', // send the login cookie cross-site
      ...opts,
    });
    if (res.status === 401) {
      showLogin();
      throw new Error('Not authenticated');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  function toast(msg, kind = '') {
    const el = $('#toast');
    el.textContent = msg;
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  function confirmModal(title, body) {
    return new Promise(resolve => {
      $('#confirm-title').textContent = title;
      $('#confirm-body').textContent = body;
      const modal = $('#confirm-modal');
      modal.classList.remove('hidden');
      const cleanup = (result) => {
        modal.classList.add('hidden');
        okBtn.removeEventListener('click', onOk);
        cancelBtn.removeEventListener('click', onCancel);
        resolve(result);
      };
      const okBtn = $('#confirm-ok');
      const cancelBtn = $('#confirm-cancel');
      const onOk = () => cleanup(true);
      const onCancel = () => cleanup(false);
      okBtn.addEventListener('click', onOk);
      cancelBtn.addEventListener('click', onCancel);
    });
  }

  // ── Auth ────────────────────────────────────────────────────────────────

  function showLogin() {
    $('#login-screen').classList.remove('hidden');
    $('#app').classList.add('hidden');
  }

  async function boot() {
    const session = await fetch(API_BASE + '/api/session', { credentials: 'include' }).then(r => r.json());
    state.authRequired = session.authRequired;
    if (!session.authed) {
      showLogin();
      return;
    }
    $('#login-screen').classList.add('hidden');
    $('#app').classList.remove('hidden');
    await loadBotAndGuilds();
  }

  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const password = $('#login-password').value;
    try {
      const res = await fetch(API_BASE + '/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Login failed');
      $('#login-error').classList.add('hidden');
      $('#login-screen').classList.add('hidden');
      $('#app').classList.remove('hidden');
      await loadBotAndGuilds();
    } catch (err) {
      $('#login-error').textContent = err.message;
      $('#login-error').classList.remove('hidden');
    }
  });

  $('#logout-btn').addEventListener('click', async () => {
    await fetch(API_BASE + '/api/logout', { method: 'POST', credentials: 'include' });
    location.reload();
  });

  // ── Bot + guild list ────────────────────────────────────────────────────

  async function loadBotAndGuilds() {
    try {
      const bot = await api('/bot');
      if (bot.ready) {
        $('#bot-avatar').src = bot.avatar;
        $('#bot-tag').textContent = bot.tag;
        $('#bot-guild-count').textContent = bot.guildCount;
        $('#bot-prefix').textContent = bot.prefix;
        $('#bot-status-dot').classList.add('online');
      } else {
        $('#bot-tag').textContent = 'starting up…';
      }
      state.guilds = await api('/guilds');
      renderGuildList();
    } catch (err) {
      console.error(err);
    }
  }

  function renderGuildList(filter = '') {
    const list = $('#guild-list');
    list.innerHTML = '';
    const f = filter.trim().toLowerCase();
    const filtered = state.guilds.filter(g => g.name.toLowerCase().includes(f));
    if (!filtered.length) {
      list.innerHTML = '<div class="muted" style="padding:10px;font-size:0.82rem;">No servers found.</div>';
      return;
    }
    for (const g of filtered) {
      const item = document.createElement('div');
      item.className = 'guild-item' + (g.id === state.activeGuildId ? ' active' : '');
      item.dataset.id = g.id;
      const initials = g.name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
      item.innerHTML = `
        ${g.icon ? `<img src="${g.icon}" alt="">` : `<div class="g-fallback">${initials}</div>`}
        <div style="flex:1;overflow:hidden;">
          <div class="g-name">${escapeHtml(g.name)}</div>
          <div class="g-members">${g.memberCount.toLocaleString()} members</div>
        </div>`;
      item.addEventListener('click', () => selectGuild(g.id));
      list.appendChild(item);
    }
  }

  $('#guild-search').addEventListener('input', e => renderGuildList(e.target.value));

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ── Guild selection ─────────────────────────────────────────────────────

  async function selectGuild(id) {
    state.activeGuildId = id;
    renderGuildList($('#guild-search').value);
    $('#empty-state').classList.add('hidden');
    $('#guild-panel').classList.remove('hidden');

    const g = state.guilds.find(x => x.id === id);
    $('#panel-icon').src = g.icon || '';
    $('#panel-icon').style.visibility = g.icon ? 'visible' : 'hidden';
    $('#panel-name').textContent = g.name;
    $('#panel-meta').textContent = `${g.memberCount.toLocaleString()} members · ID ${g.id}`;

    $('#tab-content').innerHTML = '<div class="loading">Loading…</div>';
    const [channels, roles] = await Promise.all([
      api(`/guilds/${id}/channels`),
      api(`/guilds/${id}/roles`),
    ]);
    state.channels = channels;
    state.roles = roles;
    await renderTab(state.tab);
  }

  $$('.tab').forEach(btn => {
    btn.addEventListener('click', async () => {
      $$('.tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.tab = btn.dataset.tab;
      await renderTab(state.tab);
    });
  });

  $('#leave-btn').addEventListener('click', async () => {
    const g = state.guilds.find(x => x.id === state.activeGuildId);
    const ok = await confirmModal('Leave this server?', `The bot will leave "${g.name}" immediately. You'll need to be re-invited to add it back.`);
    if (!ok) return;
    try {
      await api(`/guilds/${g.id}/leave`, { method: 'POST' });
      toast(`Left ${g.name}`, 'success');
      state.guilds = state.guilds.filter(x => x.id !== g.id);
      state.activeGuildId = null;
      renderGuildList($('#guild-search').value);
      $('#guild-panel').classList.add('hidden');
      $('#empty-state').classList.remove('hidden');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  function channelOptions(selected) {
    let out = `<option value="">— none —</option>`;
    for (const c of state.channels) {
      out += `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>#${escapeHtml(c.name)}</option>`;
    }
    return out;
  }

  function roleOptions(selected) {
    let out = `<option value="">— select a role —</option>`;
    for (const r of state.roles) {
      out += `<option value="${r.id}" ${r.id === selected ? 'selected' : ''}>${escapeHtml(r.name)}</option>`;
    }
    return out;
  }

  // ── Tab renderers ────────────────────────────────────────────────────────

  async function renderTab(tab) {
    const id = state.activeGuildId;
    const el = $('#tab-content');
    el.innerHTML = '<div class="loading">Loading…</div>';
    try {
      if (tab === 'welcome') return renderWelcomeTab(id, el);
      if (tab === 'moderation') return renderModerationTab(id, el);
      if (tab === 'automod') return renderAutomodTab(id, el);
      if (tab === 'logging') return renderLoggingTab(id, el);
      if (tab === 'giveaways') return renderGiveawaysTab(id, el);
      if (tab === 'invites') return renderInvitesTab(id, el);
      if (tab === 'blacklist') return renderBlacklistTab(id, el);
    } catch (err) {
      el.innerHTML = `<div class="loading">${escapeHtml(err.message)}</div>`;
    }
  }

  // ── Welcome & Leave ──────────────────────────────────────────────────────

  async function renderWelcomeTab(id, el) {
    const cfg = await api(`/guilds/${id}/welcome`);
    el.innerHTML = `
      <div class="card">
        <div class="card-head"><h3>Join messages</h3>${switchHtml('w-join-enabled', cfg.joinEnabled)}</div>
        <p class="card-desc muted">Sent automatically whenever someone joins the server.</p>
        <div class="field"><label>Channel</label><select id="w-join-channel">${channelOptions(cfg.joinChannelId)}</select></div>
        <div class="field"><label>Message</label><textarea id="w-join-message">${escapeHtml(cfg.joinMessage)}</textarea>
          <div class="placeholders"><code>{user}</code><code>{username}</code><code>{server}</code><code>{membercount}</code><code>{inviter}</code></div>
        </div>
        <button class="save-btn" id="w-join-save">Save join settings</button>
      </div>

      <div class="card">
        <div class="card-head"><h3>Leave messages</h3>${switchHtml('w-leave-enabled', cfg.leaveEnabled)}</div>
        <p class="card-desc muted">Sent automatically whenever someone leaves the server.</p>
        <div class="field"><label>Channel</label><select id="w-leave-channel">${channelOptions(cfg.leaveChannelId)}</select></div>
        <div class="field"><label>Message</label><textarea id="w-leave-message">${escapeHtml(cfg.leaveMessage)}</textarea>
          <div class="placeholders"><code>{user}</code><code>{username}</code><code>{server}</code><code>{membercount}</code></div>
        </div>
        <button class="save-btn" id="w-leave-save">Save leave settings</button>
      </div>
    `;

    $('#w-join-save').addEventListener('click', async () => {
      await saveConfig(`/guilds/${id}/welcome`, {
        joinEnabled: $('#w-join-enabled').checked,
        joinChannelId: $('#w-join-channel').value || null,
        joinMessage: $('#w-join-message').value,
      });
    });
    $('#w-leave-save').addEventListener('click', async () => {
      await saveConfig(`/guilds/${id}/welcome`, {
        leaveEnabled: $('#w-leave-enabled').checked,
        leaveChannelId: $('#w-leave-channel').value || null,
        leaveMessage: $('#w-leave-message').value,
      });
    });
  }

  // ── Moderation ───────────────────────────────────────────────────────────

  const WARN_ACTIONS = ['mute_10m', 'mute_30m', 'mute_1h', 'mute_6h', 'mute_24h', 'mute_7d', 'kick', 'ban'];

  async function renderModerationTab(id, el) {
    const cfg = await api(`/guilds/${id}/moderation`);
    const thresholdRows = Object.entries(cfg.warnThresholds || {})
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([count, action]) => `
        <tr>
          <td>${count} warning${count == 1 ? '' : 's'}</td>
          <td class="mono">${action}</td>
          <td><button class="ghost-btn" data-remove-threshold="${count}">Remove</button></td>
        </tr>`).join('');

    el.innerHTML = `
      <div class="card">
        <h3>Moderation log</h3>
        <p class="card-desc muted">Where warns, mutes, bans and kicks get logged.</p>
        <div class="stat-row" style="margin-bottom:14px;">
          <div class="stat"><div class="num">${cfg.warnCount}</div><div class="lbl">users warned</div></div>
          <div class="stat"><div class="num">${cfg.caseCount}</div><div class="lbl">total cases</div></div>
        </div>
        <div class="field"><label>Log channel</label><select id="m-log-channel">${channelOptions(cfg.logChannelId)}</select></div>
        <button class="save-btn" id="m-log-save">Save log channel</button>
      </div>

      <div class="card">
        <h3>Warn escalation</h3>
        <p class="card-desc muted">Automatically take action once a member hits a warn count.</p>
        <table class="entries-table">
          <thead><tr><th>Threshold</th><th>Action</th><th></th></tr></thead>
          <tbody id="m-threshold-rows">${thresholdRows || '<tr><td colspan="3" class="muted">No thresholds configured.</td></tr>'}</tbody>
        </table>
        <div class="inline-add">
          <input type="text" id="m-threshold-count" placeholder="Warn count, e.g. 3" />
          <select id="m-threshold-action">${WARN_ACTIONS.map(a => `<option value="${a}">${a}</option>`).join('')}</select>
          <button id="m-threshold-add">Add</button>
        </div>
      </div>
    `;

    $('#m-log-save').addEventListener('click', async () => {
      await saveConfig(`/guilds/${id}/moderation`, { logChannelId: $('#m-log-channel').value || null });
    });

    el.querySelectorAll('[data-remove-threshold]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const count = btn.dataset.removeThreshold;
        const next = { ...cfg.warnThresholds };
        delete next[count];
        await saveConfig(`/guilds/${id}/moderation`, { warnThresholds: next });
        renderModerationTab(id, el);
      });
    });

    $('#m-threshold-add').addEventListener('click', async () => {
      const count = $('#m-threshold-count').value.trim();
      const action = $('#m-threshold-action').value;
      if (!/^\d+$/.test(count) || Number(count) < 1) return toast('Enter a valid warn count', 'error');
      const next = { ...cfg.warnThresholds, [count]: action };
      await saveConfig(`/guilds/${id}/moderation`, { warnThresholds: next });
      renderModerationTab(id, el);
    });
  }

  // ── AutoMod ──────────────────────────────────────────────────────────────

  const AUTOMOD_MODULES = [
    { key: 'antiSpam', title: 'Anti-spam', desc: 'Limits how many messages a member can send in a short window.',
      fields: [['maxMessages', 'Max messages'], ['interval', 'Window (ms)']], actions: ['delete', 'mute_10m', 'mute_30m', 'mute_1h', 'kick'] },
    { key: 'antiRaid', title: 'Anti-raid', desc: 'Detects a burst of joins and locks the server down.',
      fields: [['joinThreshold', 'Joins to trigger'], ['joinInterval', 'Window (ms)']], actions: ['lockdown', 'kick', 'ban'] },
    { key: 'wordFilter', title: 'Word filter', desc: 'Blocks messages containing banned words.',
      fields: [], words: true, actions: ['delete', 'delete_warn', 'mute_10m'] },
    { key: 'linkFilter', title: 'Link filter', desc: 'Blocks links from members, except whitelisted domains.',
      fields: [], whitelist: true, actions: ['delete', 'delete_warn'] },
    { key: 'capsFilter', title: 'Caps filter', desc: 'Blocks messages that are mostly uppercase.',
      fields: [['threshold', 'Caps % threshold'], ['minLength', 'Min message length']], actions: ['delete', 'delete_warn'] },
    { key: 'inviteFilter', title: 'Invite filter', desc: 'Blocks Discord invite links posted by members.',
      fields: [], actions: ['delete', 'delete_warn', 'mute_10m'] },
    { key: 'mentionSpam', title: 'Mention spam', desc: 'Blocks messages that mention too many users/roles at once.',
      fields: [['maxMentions', 'Max mentions']], actions: ['delete', 'mute_30m', 'kick'] },
  ];

  async function renderAutomodTab(id, el) {
    const cfg = await api(`/guilds/${id}/automod`);
    let html = `
      <div class="card">
        <div class="card-head"><h3>AutoMod</h3>${switchHtml('am-enabled', cfg.enabled)}</div>
        <p class="card-desc muted">Master switch — turn everything below off at once.</p>
        <div class="field"><label>AutoMod log channel</label><select id="am-log-channel">${channelOptions(cfg.logChannelId)}</select></div>
        <div class="field"><label>Ignored channels</label>
          <div class="chip-list" id="am-ignored-channels-chips"></div>
          <div class="inline-add">
            <select id="am-ignored-channel-select">${channelOptions()}</select>
            <button id="am-ignored-channel-add">Add</button>
          </div>
        </div>
        <div class="field"><label>Ignored roles</label>
          <div class="chip-list" id="am-ignored-roles-chips"></div>
          <div class="inline-add">
            <select id="am-ignored-role-select">${roleOptions()}</select>
            <button id="am-ignored-role-add">Add</button>
          </div>
        </div>
        <button class="save-btn" id="am-master-save">Save</button>
      </div>
    `;

    for (const mod of AUTOMOD_MODULES) {
      const sub = cfg[mod.key] || {};
      html += `
        <div class="card">
          <div class="card-head"><h3>${mod.title}</h3>${switchHtml('am-' + mod.key + '-enabled', sub.enabled)}</div>
          <p class="card-desc muted">${mod.desc}</p>
          ${mod.fields.length ? `<div class="sub-grid">${mod.fields.map(([k, label]) => `
            <div class="field"><label>${label}</label><input type="text" id="am-${mod.key}-${k}" value="${sub[k] ?? ''}" /></div>
          `).join('')}</div>` : ''}
          <div class="field"><label>Action</label>
            <select id="am-${mod.key}-action">${mod.actions.map(a => `<option value="${a}" ${sub.action === a ? 'selected' : ''}>${a}</option>`).join('')}</select>
          </div>
          ${mod.words ? `
            <div class="field"><label>Banned words</label>
              <div class="chip-list" id="am-words-chips">${(sub.words || []).map(w => chipHtml(w, 'word')).join('')}</div>
              <div class="inline-add"><input type="text" id="am-words-input" placeholder="Add a word…" /><button id="am-words-add">Add</button></div>
            </div>` : ''}
          ${mod.whitelist ? `
            <div class="field"><label>Whitelisted domains</label>
              <div class="chip-list" id="am-whitelist-chips">${(sub.whitelist || []).map(w => chipHtml(w, 'domain')).join('')}</div>
              <div class="inline-add"><input type="text" id="am-whitelist-input" placeholder="e.g. tenor.com" /><button id="am-whitelist-add">Add</button></div>
            </div>` : ''}
          <button class="save-btn" data-save-module="${mod.key}">Save ${mod.title.toLowerCase()}</button>
        </div>
      `;
    }
    el.innerHTML = html;

    let ignoredChannels = [...(cfg.ignoredChannels || [])];
    let ignoredRoles = [...(cfg.ignoredRoles || [])];

    function renderIgnoredChips(containerId, arr, lookup) {
      const container = document.getElementById(containerId);
      container.innerHTML = arr.map(itemId => {
        const found = lookup.find(x => x.id === itemId);
        const label = found ? found.name : itemId;
        return idChipHtml(label, itemId);
      }).join('');
      container.querySelectorAll('.chip button').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = arr.indexOf(btn.dataset.val);
          if (idx >= 0) arr.splice(idx, 1);
          renderIgnoredChips(containerId, arr, lookup);
        });
      });
    }
    renderIgnoredChips('am-ignored-channels-chips', ignoredChannels, state.channels);
    renderIgnoredChips('am-ignored-roles-chips', ignoredRoles, state.roles);

    $('#am-ignored-channel-add').addEventListener('click', () => {
      const val = $('#am-ignored-channel-select').value;
      if (val && !ignoredChannels.includes(val)) ignoredChannels.push(val);
      renderIgnoredChips('am-ignored-channels-chips', ignoredChannels, state.channels);
    });
    $('#am-ignored-role-add').addEventListener('click', () => {
      const val = $('#am-ignored-role-select').value;
      if (val && !ignoredRoles.includes(val)) ignoredRoles.push(val);
      renderIgnoredChips('am-ignored-roles-chips', ignoredRoles, state.roles);
    });

    $('#am-master-save').addEventListener('click', async () => {
      await saveConfig(`/guilds/${id}/automod`, {
        enabled: $('#am-enabled').checked,
        logChannelId: $('#am-log-channel').value || null,
        ignoredChannels,
        ignoredRoles,
      });
    });

    let wordList = [...(cfg.wordFilter?.words || [])];
    let whitelist = [...(cfg.linkFilter?.whitelist || [])];

    function renderChipList(containerId, arr, kind) {
      const container = document.getElementById(containerId);
      if (!container) return;
      container.innerHTML = arr.map(w => chipHtml(w, kind)).join('');
      container.querySelectorAll('.chip button').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = arr.indexOf(btn.dataset.val);
          if (idx >= 0) arr.splice(idx, 1);
          renderChipList(containerId, arr, kind);
        });
      });
    }
    renderChipList('am-words-chips', wordList, 'word');
    renderChipList('am-whitelist-chips', whitelist, 'domain');

    const wordsAdd = $('#am-words-add');
    if (wordsAdd) wordsAdd.addEventListener('click', () => {
      const val = $('#am-words-input').value.trim().toLowerCase();
      if (!val) return;
      wordList.push(val);
      $('#am-words-input').value = '';
      renderChipList('am-words-chips', wordList, 'word');
    });

    const whitelistAdd = $('#am-whitelist-add');
    if (whitelistAdd) whitelistAdd.addEventListener('click', () => {
      const val = $('#am-whitelist-input').value.trim().toLowerCase();
      if (!val) return;
      whitelist.push(val);
      $('#am-whitelist-input').value = '';
      renderChipList('am-whitelist-chips', whitelist, 'domain');
    });

    el.querySelectorAll('[data-save-module]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.saveModule;
        const mod = AUTOMOD_MODULES.find(m => m.key === key);
        const payload = { enabled: $(`#am-${key}-enabled`).checked, action: $(`#am-${key}-action`).value };
        for (const [f] of mod.fields) {
          const num = Number($(`#am-${key}-${f}`).value);
          if (!Number.isNaN(num)) payload[f] = num;
        }
        if (mod.words) payload.words = wordList;
        if (mod.whitelist) payload.whitelist = whitelist;
        await saveConfig(`/guilds/${id}/automod`, { [key]: payload });
      });
    });
  }

  function chipHtml(val, kind) {
    return `<span class="chip">${escapeHtml(val)}<button data-val="${escapeHtml(val)}" data-kind="${kind}">×</button></span>`;
  }

  function idChipHtml(label, id) {
    return `<span class="chip">${escapeHtml(label)}<button data-val="${escapeHtml(id)}">×</button></span>`;
  }

  // ── Logging ──────────────────────────────────────────────────────────────

  async function renderLoggingTab(id, el) {
    const cfg = await api(`/guilds/${id}/logging`);
    el.innerHTML = `
      <div class="card">
        <div class="card-head"><h3>Server logs</h3>${switchHtml('l-logging-enabled', cfg.logging.enabled)}</div>
        <p class="card-desc muted">Message edits/deletes, bans, channel and role changes, and more.</p>
        <div class="field"><label>Channel</label><select id="l-logging-channel">${channelOptions(cfg.logging.channelId)}</select></div>
        <button class="save-btn" id="l-logging-save">Save</button>
      </div>

      <div class="card">
        <div class="card-head"><h3>Auto-ping</h3>${switchHtml('l-autoping-enabled', cfg.autoping.enabled)}</div>
        <p class="card-desc muted">Sends a recurring reminder message to a channel.</p>
        <div class="field"><label>Channel</label><select id="l-autoping-channel">${channelOptions(cfg.autoping.channelId)}</select></div>
        <div class="field"><label>Message</label><textarea id="l-autoping-message">${escapeHtml(cfg.autoping.message || '')}</textarea></div>
        <button class="save-btn" id="l-autoping-save">Save</button>
      </div>

      <div class="card">
        <div class="card-head"><h3>Vanity role</h3>${switchHtml('l-vanity-enabled', cfg.vanityrole.enabled)}</div>
        <p class="card-desc muted">Grants a role to members who have a chosen status/watching text set.</p>
        <div class="field"><label>Status text to match</label><input type="text" id="l-vanity-status" value="${escapeHtml(cfg.vanityrole.status || '')}" /></div>
        <div class="row">
          <div class="field"><label>Role to grant</label><select id="l-vanity-role">${roleOptions(cfg.vanityrole.roleId)}</select></div>
          <div class="field"><label>Log channel</label><select id="l-vanity-log-channel">${channelOptions(cfg.vanityrole.logChannelId)}</select></div>
        </div>
        <button class="save-btn" id="l-vanity-save">Save</button>
      </div>
    `;

    $('#l-logging-save').addEventListener('click', () => saveConfig(`/guilds/${id}/logging`, {
      logging: { enabled: $('#l-logging-enabled').checked, channelId: $('#l-logging-channel').value || null },
    }));
    $('#l-autoping-save').addEventListener('click', () => saveConfig(`/guilds/${id}/logging`, {
      autoping: { enabled: $('#l-autoping-enabled').checked, channelId: $('#l-autoping-channel').value || null, message: $('#l-autoping-message').value },
    }));
    $('#l-vanity-save').addEventListener('click', () => saveConfig(`/guilds/${id}/logging`, {
      vanityrole: {
        enabled: $('#l-vanity-enabled').checked,
        status: $('#l-vanity-status').value,
        roleId: $('#l-vanity-role').value || null,
        logChannelId: $('#l-vanity-log-channel').value || null,
      },
    }));
  }

  // ── Giveaways ────────────────────────────────────────────────────────────

  const GV_SUBTABS = [
    { key: 'active', label: 'Active & Past' },
    { key: 'create', label: 'Create' },
    { key: 'roles', label: 'Bonus Roles' },
  ];

  async function renderGiveawaysTab(id, el) {
    if (!state.gvSubTab) state.gvSubTab = 'active';
    if (!state.gvCreateRoles) state.gvCreateRoles = [];

    el.innerHTML = `
      <div class="subnav" id="gv-subnav">
        ${GV_SUBTABS.map(t => `<button class="subnav-btn${state.gvSubTab === t.key ? ' active' : ''}" data-gv-sub="${t.key}">${t.label}</button>`).join('')}
      </div>
      <div id="gv-subcontent"></div>
    `;

    el.querySelectorAll('[data-gv-sub]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.gvSubTab = btn.dataset.gvSub;
        renderGiveawaysTab(id, el);
      });
    });

    const sub = $('#gv-subcontent');
    if (state.gvSubTab === 'active') return renderGiveawayActiveList(id, sub);
    if (state.gvSubTab === 'create') return renderGiveawayCreateForm(id, sub);
    return renderGiveawayRolesSection(id, sub);
  }

  // ── Active / past giveaways list ───────────────────────────────────────

  function fmtCountdown(endTime) {
    const diff = endTime - Date.now();
    if (diff <= 0) return 'Ended';
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${mins}m left`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ${mins % 60}m left`;
    const days = Math.floor(hrs / 24);
    return `${days}d ${hrs % 24}h left`;
  }

  async function renderGiveawayActiveList(id, el) {
    el.innerHTML = '<div class="loading">Loading…</div>';
    const giveaways = await api(`/guilds/${id}/giveaways`);

    if (!giveaways.length) {
      el.innerHTML = `<div class="card"><p class="muted" style="margin:0;">No giveaways yet — use the Create tab to launch one.</p></div>`;
      return;
    }

    el.innerHTML = giveaways.map(g => {
      const channel = state.channels.find(c => c.id === g.channelId);
      const badges = [];
      badges.push(`<span class="badge ${g.ended ? 'badge-muted' : 'badge-live'}">${g.ended ? 'Ended' : fmtCountdown(g.endTime)}</span>`);
      if (g.requiredInvite) badges.push(`<span class="badge badge-lock" title="Requires joining ${escapeHtml(g.requiredInvite.guildName)}">🔒 Join required</span>`);
      if (g.pending > 0) badges.push(`<span class="badge badge-pending">${g.pending} pending join</span>`);

      return `
      <div class="card gv-card">
        <div class="gv-card-head">
          <div>
            <h3 style="margin-bottom:4px;">${escapeHtml(g.prize)}</h3>
            <div class="muted" style="font-size:0.82rem;">#${channel ? escapeHtml(channel.name) : 'unknown-channel'} · ${g.winnersCount} winner${g.winnersCount === 1 ? '' : 's'} · hosted by ${escapeHtml(g.hostName)}</div>
          </div>
          <div class="gv-badges">${badges.join('')}</div>
        </div>
        <div class="stat-row" style="margin:12px 0;">
          <div class="stat"><div class="num">${g.entries}</div><div class="lbl">entries</div></div>
          <div class="stat"><div class="num">${Object.keys(g.extraEntryRoles || {}).length}</div><div class="lbl">bonus roles</div></div>
        </div>
        ${g.requiredInvite ? `<p class="card-desc muted">Requires joining <strong>${escapeHtml(g.requiredInvite.guildName)}</strong> — ${escapeHtml(g.requiredInvite.url)}</p>` : ''}
        <div class="gv-actions">
          ${!g.ended ? `<button class="ghost-btn" data-gv-end="${g.messageId}">End now</button>` : ''}
          ${g.ended && g.entries > 0 ? `<button class="ghost-btn" data-gv-reroll="${g.messageId}">Reroll winner</button>` : ''}
          <button class="danger-btn" data-gv-delete="${g.messageId}">Delete</button>
        </div>
      </div>`;
    }).join('');

    el.querySelectorAll('[data-gv-end]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await api(`/guilds/${id}/giveaways/${btn.dataset.gvEnd}/end`, { method: 'POST' });
          toast('Giveaway ended', 'success');
          renderGiveawayActiveList(id, el);
        } catch (err) { toast(err.message, 'error'); }
      });
    });

    el.querySelectorAll('[data-gv-reroll]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await api(`/guilds/${id}/giveaways/${btn.dataset.gvReroll}/reroll`, { method: 'POST' });
          toast('Rerolled a new winner', 'success');
        } catch (err) { toast(err.message, 'error'); }
      });
    });

    el.querySelectorAll('[data-gv-delete]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const ok = await confirmModal('Delete this giveaway?', 'This removes the giveaway message and all its entry data. This can\'t be undone.');
        if (!ok) return;
        try {
          await api(`/guilds/${id}/giveaways/${btn.dataset.gvDelete}`, { method: 'DELETE' });
          toast('Deleted', 'success');
          renderGiveawayActiveList(id, el);
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  // ── Create giveaway ─────────────────────────────────────────────────────

  async function renderGiveawayCreateForm(id, el) {
    el.innerHTML = `
      <div class="card">
        <h3>Create a giveaway</h3>
        <p class="card-desc muted">Starts immediately in the channel you pick.</p>

        <div class="row">
          <div class="field"><label>Channel</label><select id="gvc-channel">${channelOptions()}</select></div>
          <div class="field"><label>Winners</label><input type="number" id="gvc-winners" min="1" value="1" /></div>
        </div>

        <div class="field"><label>Prize / name</label><input type="text" id="gvc-prize" placeholder="e.g. Nitro Classic" /></div>

        <div class="row">
          <div class="field"><label>Duration</label><input type="text" id="gvc-duration" placeholder="e.g. 10m, 2h, 1d" /></div>
          <div class="field"><label>Banner URL (optional)</label><input type="text" id="gvc-banner" placeholder="https://…/image.png" /></div>
        </div>

        <div class="field">
          <label>Bonus-entry roles for this giveaway (optional)</label>
          <p class="card-desc muted" style="margin-top:0;">Leave empty to use the server's default bonus roles automatically.</p>
          <table class="entries-table">
            <thead><tr><th>Role</th><th>Bonus</th><th></th></tr></thead>
            <tbody id="gvc-role-rows">${state.gvCreateRoles.length ? '' : '<tr><td colspan="3" class="muted">Using server defaults.</td></tr>'}</tbody>
          </table>
          <div class="inline-add">
            <select id="gvc-role-select">${roleOptions()}</select>
            <input type="text" id="gvc-role-bonus" placeholder="Bonus, e.g. 3" style="max-width:140px;" />
            <button id="gvc-role-add">Add</button>
          </div>
        </div>

        <div class="field">
          <div class="card-head" style="margin-bottom:6px;"><label style="margin:0;">Require joining another server (optional)</label></div>
          <input type="text" id="gvc-join-invite" placeholder="discord.gg/your-invite" />
          <p class="card-desc muted">
            Entrants who haven't joined this server get DM'd instructions, reminded hourly, and removed after 10 hours if they never join.
            The bot must already be a member of that server to verify.
          </p>
        </div>

        <button class="save-btn" id="gvc-submit">Start giveaway</button>
      </div>
    `;

    function renderRoleRows() {
      const tbody = $('#gvc-role-rows');
      if (!state.gvCreateRoles.length) {
        tbody.innerHTML = '<tr><td colspan="3" class="muted">Using server defaults.</td></tr>';
        return;
      }
      tbody.innerHTML = state.gvCreateRoles.map(({ roleId, bonus }) => {
        const role = state.roles.find(r => r.id === roleId);
        return `<tr>
          <td>${role ? escapeHtml(role.name) : roleId}</td>
          <td class="mono">+${bonus} entries</td>
          <td><button class="ghost-btn" data-gvc-remove-role="${roleId}">Remove</button></td>
        </tr>`;
      }).join('');
      tbody.querySelectorAll('[data-gvc-remove-role]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.gvCreateRoles = state.gvCreateRoles.filter(r => r.roleId !== btn.dataset.gvcRemoveRole);
          renderRoleRows();
        });
      });
    }
    renderRoleRows();

    $('#gvc-role-add').addEventListener('click', () => {
      const roleId = $('#gvc-role-select').value;
      const bonus = Number($('#gvc-role-bonus').value);
      if (!roleId) return toast('Choose a role', 'error');
      if (!Number.isFinite(bonus) || bonus < 0) return toast('Enter a valid bonus amount', 'error');
      state.gvCreateRoles = state.gvCreateRoles.filter(r => r.roleId !== roleId);
      state.gvCreateRoles.push({ roleId, bonus });
      $('#gvc-role-bonus').value = '';
      renderRoleRows();
    });

    $('#gvc-submit').addEventListener('click', async () => {
      const channelId = $('#gvc-channel').value;
      const winnersCount = Number($('#gvc-winners').value);
      const prize = $('#gvc-prize').value.trim();
      const duration = $('#gvc-duration').value.trim();
      const bannerUrl = $('#gvc-banner').value.trim() || null;
      const joinInvite = $('#gvc-join-invite').value.trim() || null;

      if (!channelId) return toast('Choose a channel', 'error');
      if (!prize) return toast('Enter a prize/name', 'error');
      if (!duration) return toast('Enter a duration, e.g. 10m', 'error');
      if (!Number.isFinite(winnersCount) || winnersCount < 1) return toast('Enter a valid winners count', 'error');

      const roles = {};
      for (const { roleId, bonus } of state.gvCreateRoles) roles[roleId] = bonus;

      const btn = $('#gvc-submit');
      btn.disabled = true;
      btn.textContent = 'Starting…';
      try {
        await api(`/guilds/${id}/giveaways`, {
          method: 'POST',
          body: JSON.stringify({ channelId, winnersCount, prize, duration, bannerUrl, roles, joinInvite }),
        });
        toast('Giveaway started', 'success');
        state.gvCreateRoles = [];
        state.gvSubTab = 'active';
        await renderGiveawaysTab(id, el.parentElement);
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Start giveaway';
      }
    });
  }

  // ── Default bonus-entry roles (server-wide) ─────────────────────────────

  async function renderGiveawayRolesSection(id, el) {
    const defaults = await api(`/guilds/${id}/giveaway-defaults`);
    const rows = Object.entries(defaults).map(([roleId, bonus]) => {
      const role = state.roles.find(r => r.id === roleId);
      return `<tr>
        <td>${role ? escapeHtml(role.name) : roleId}</td>
        <td class="mono">+${bonus} entries</td>
        <td><button class="ghost-btn" data-remove-role="${roleId}">Remove</button></td>
      </tr>`;
    }).join('');

    el.innerHTML = `
      <div class="card">
        <h3>Default bonus-entry roles</h3>
        <p class="card-desc muted">Applied automatically to every new giveaway unless it specifies its own roles.</p>
        <table class="entries-table">
          <thead><tr><th>Role</th><th>Bonus</th><th></th></tr></thead>
          <tbody id="gv-rows">${rows || '<tr><td colspan="3" class="muted">No default bonus roles set.</td></tr>'}</tbody>
        </table>
        <div class="inline-add">
          <select id="gv-role">${roleOptions()}</select>
          <input type="text" id="gv-bonus" placeholder="Bonus entries, e.g. 3" style="max-width:140px;" />
          <button id="gv-add">Add</button>
        </div>
      </div>
    `;

    el.querySelectorAll('[data-remove-role]').forEach(btn => {
      btn.addEventListener('click', async () => {
        await api(`/guilds/${id}/giveaway-defaults`, { method: 'PUT', body: JSON.stringify({ remove: btn.dataset.removeRole }) });
        toast('Removed', 'success');
        renderGiveawayRolesSection(id, el);
      });
    });

    $('#gv-add').addEventListener('click', async () => {
      const roleId = $('#gv-role').value;
      const bonus = Number($('#gv-bonus').value);
      if (!roleId) return toast('Choose a role', 'error');
      if (!Number.isFinite(bonus) || bonus < 0) return toast('Enter a valid bonus amount', 'error');
      await api(`/guilds/${id}/giveaway-defaults`, { method: 'PUT', body: JSON.stringify({ roleId, bonus }) });
      toast('Saved', 'success');
      renderGiveawayRolesSection(id, el);
    });
  }

  // ── Custom Invite ────────────────────────────────────────────────────────

  async function renderInvitesTab(id, el) {
    const cfg = await api(`/guilds/${id}/custominvite`);
    el.innerHTML = `
      <div class="card">
        <h3>Custom invite channel</h3>
        <p class="card-desc muted">Where the bot creates the permanent personal invite links members get from <code>/custominvite</code>. Leave unset to fall back to the server's system channel.</p>
        <div class="field"><label>Channel</label><select id="ci-channel">${channelOptions(cfg.channelId)}</select></div>
        <button class="save-btn" id="ci-save">Save</button>
      </div>
    `;
    $('#ci-save').addEventListener('click', () => saveConfig(`/guilds/${id}/custominvite`, { channelId: $('#ci-channel').value || null }));
  }

  // ── Blacklist ────────────────────────────────────────────────────────────

  async function renderBlacklistTab(id, el) {
    const entries = await api(`/guilds/${id}/blacklist`);
    const rows = entries.map(e => `
      <tr>
        <td>${escapeHtml(e.tag)}</td>
        <td class="mono">${e.id}</td>
        <td><button class="ghost-btn" data-remove-blacklist="${e.id}">Remove</button></td>
      </tr>`).join('');

    el.innerHTML = `
      <div class="card">
        <h3>Blacklist</h3>
        <p class="card-desc muted">Blacklisted users are flagged by the bot's moderation tooling. Add someone by their user ID.</p>
        <table class="entries-table">
          <thead><tr><th>User</th><th>ID</th><th></th></tr></thead>
          <tbody id="bl-rows">${rows || '<tr><td colspan="3" class="muted">No one is blacklisted.</td></tr>'}</tbody>
        </table>
        <div class="inline-add">
          <input type="text" id="bl-add-id" placeholder="User ID (e.g. 123456789012345678)" />
          <button id="bl-add">Add</button>
        </div>
      </div>
    `;

    el.querySelectorAll('[data-remove-blacklist]').forEach(btn => {
      btn.addEventListener('click', async () => {
        await api(`/guilds/${id}/blacklist`, { method: 'PUT', body: JSON.stringify({ remove: btn.dataset.removeBlacklist }) });
        toast('Removed', 'success');
        renderBlacklistTab(id, el);
      });
    });

    $('#bl-add').addEventListener('click', async () => {
      const val = $('#bl-add-id').value.trim();
      if (!/^\d{5,25}$/.test(val)) return toast('Enter a valid user ID', 'error');
      await api(`/guilds/${id}/blacklist`, { method: 'PUT', body: JSON.stringify({ add: val }) });
      toast('Added', 'success');
      renderBlacklistTab(id, el);
    });
  }

  // ── Shared helpers ───────────────────────────────────────────────────────

  function switchHtml(id, checked) {
    return `<label class="switch"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''}><span class="slider"></span></label>`;
  }

  async function saveConfig(path, body) {
    try {
      await api(path, { method: 'PUT', body: JSON.stringify(body) });
      toast('Saved', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  boot();
})();
