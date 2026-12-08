(function () {
  'use strict';
  const FB = window.FitBite;
  const $ = (id) => document.getElementById(id);
  const MAX_PROFILES = 6;
  let managing = false;
  let editingId = null;
  let color = FB.users.COLORS[0];
  let deleteArmed = false;

  // Only allow same-site page names as the place to go after picking.
  function nextPage() {
    const n = new URLSearchParams(location.search).get('next') || '';
    return /^[a-z]+\.html(\?.*)?$/i.test(n) && !n.startsWith('profiles') ? n : 'index.html';
  }

  function enter(id) {
    FB.users.setActive(id);
    location.href = nextPage();
  }

  function renderGrid() {
    const users = FB.users.list();
    const grid = $('grid');
    grid.innerHTML = '';
    $('picker').classList.toggle('managing', managing);
    $('who-title').textContent = managing ? 'Manage profiles' : users.length ? "Who's using FitBite?" : 'Welcome to FitBite';
    $('who-sub').textContent = managing
      ? 'Choose a profile to rename it, change its colour or delete it.'
      : users.length ? 'Pick your profile. Each profile keeps its own water, calories, body details and saved swaps.'
        : 'Create a profile to get started. Everyone in your household can have their own.';
    $('manage').classList.toggle('hidden', !users.length);
    $('manage').textContent = managing ? 'Done' : 'Manage profiles';

    users.forEach((u) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'profile-tile';
      b.innerHTML = FB.ui.avatar(u) + '<span class="pname">' + FB.ui.esc(u.name) + '</span>' + (managing ? '<span class="tag">Edit</span>' : '');
      b.setAttribute('aria-label', (managing ? 'Edit ' : 'Continue as ') + u.name);
      b.addEventListener('click', () => (managing ? openEditor(u) : enter(u.id)));
      grid.append(b);
    });

    if (users.length < MAX_PROFILES && !managing) {
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'profile-tile add';
      add.innerHTML = '<span class="avatar" aria-hidden="true"><svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span><span class="pname">Add profile</span>';
      add.addEventListener('click', () => openEditor(null));
      grid.append(add);
    }
  }

  function renderColors() {
    const host = $('colors');
    host.innerHTML = '';
    FB.users.COLORS.forEach((c) => {
      const s = document.createElement('button');
      s.type = 'button';
      s.className = 'swatch' + (c === color ? ' on' : '');
      s.style.background = c;
      s.setAttribute('role', 'radio');
      s.setAttribute('aria-checked', String(c === color));
      s.setAttribute('aria-label', 'Colour ' + c);
      s.addEventListener('click', () => { color = c; renderColors(); renderPreview(); });
      host.append(s);
    });
  }

  function renderPreview() {
    $('preview').innerHTML = FB.ui.avatar({ name: $('name').value || '?', color }, 64);
  }

  function openEditor(user) {
    editingId = user ? user.id : null;
    color = user ? user.color : FB.users.COLORS[FB.users.list().length % FB.users.COLORS.length];
    $('name').value = user ? user.name : '';
    $('form-title').textContent = user ? 'Edit profile' : 'Add a profile';
    $('delete').classList.toggle('hidden', !user);
    $('delete-note').classList.toggle('hidden', !user);
    resetDelete();
    renderColors();
    renderPreview();
    $('picker').classList.add('hidden');
    $('editor').classList.remove('hidden');
    $('name').focus();
  }

  function closeEditor() {
    $('editor').classList.add('hidden');
    $('picker').classList.remove('hidden');
    renderGrid();
  }

  function resetDelete() {
    deleteArmed = false;
    $('delete').textContent = 'Delete profile';
  }

  $('name').addEventListener('input', renderPreview);
  $('cancel').addEventListener('click', closeEditor);
  $('manage').addEventListener('click', () => { managing = !managing; renderGrid(); });

  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('name').value.trim();
    if (!name) return;
    const clash = FB.users.list().some((u) => u.id !== editingId && u.name.toLowerCase() === name.toLowerCase());
    if (clash) { FB.ui.toast('There is already a profile called ' + name + '.'); return; }
    if (editingId) {
      FB.users.update(editingId, { name, color });
      FB.ui.toast('Profile updated.');
      closeEditor();
    } else {
      const u = FB.users.create(name, color);
      enter(u.id);
    }
  });

  // Two-tap confirm instead of a browser dialog
  $('delete').addEventListener('click', () => {
    if (!editingId) return;
    if (!deleteArmed) {
      deleteArmed = true;
      $('delete').textContent = 'Tap again to delete';
      setTimeout(resetDelete, 3000);
      return;
    }
    FB.users.remove(editingId);
    FB.ui.toast('Profile deleted.');
    if (!FB.users.list().length) managing = false;
    closeEditor();
  });

  if (!FB.users.list().length) openEditor(null);
  else renderGrid();
})();
