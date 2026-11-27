const $ = (id) => document.getElementById(id);
let state = { people: [], questions: [], version: 0 };
let editing = null;
let personVersion = null;
let settingsVersion = null;
let toastTimer;
const node = (tag, text, cls) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (cls) el.className = cls; return el; };
async function api(path, options = {}) {
  const response = await fetch(`/gifting/api${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  const data = await response.json().catch(() => ({ error: 'The app is unavailable. Please try again shortly.' }));
  if (!response.ok) {
    if (response.status === 401) locked();
    throw new Error(data.error || 'Something went wrong. Please try again.');
  }
  return data;
}
function locked() { $('entrance').hidden = false; $('home').hidden = true; $('header-actions').hidden = true; document.querySelectorAll('dialog[open]').forEach(d => d.close()); state = { people: [], questions: [], version: 0 }; $('people').replaceChildren(); $('person-view').replaceChildren(); $('person-fields').replaceChildren(); }
async function load() { state = await api('/state'); $('entrance').hidden = true; $('home').hidden = false; $('header-actions').hidden = false; render(); }
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 3500); }
function render() {
  const filter = $('search').value.trim().toLowerCase();
  const people = state.people.filter(p => p.name.toLowerCase().includes(filter)).sort((a, b) => a.name.localeCompare(b.name));
  $('people').replaceChildren(); $('person-count').textContent = state.people.length;
  $('empty').hidden = state.people.length > 0; $('search').parentElement.hidden = state.people.length === 0; $('no-results').hidden = people.length > 0 || !state.people.length;
  for (const person of people) {
    const card = node('article', undefined, 'person-card');
    card.append(node('div', person.name.split(/\s+/).map(n => [...n][0]).slice(0, 2).join('').toUpperCase(), 'avatar'), node('h3', person.name));
    const answered = state.questions.filter(q => person.answers[q.id]?.length || (q.type === 'multiple' && person.otherAnswers?.[q.id]?.length)).length;
    card.append(node('p', `${answered} of ${state.questions.length} questions answered`));
    const actions = node('div', undefined, 'card-actions');
    for (const [label, cls, handler] of [['View', 'primary', () => viewPerson(person)], ['Edit', 'secondary', () => editPerson(person)]]) { const b = node('button', label, cls); b.setAttribute('aria-label', `${label} ${person.name}`); b.onclick = handler; actions.append(b); }
    card.append(actions); $('people').append(card);
  }
}
function editPerson(person = null) {
  editing = person; personVersion = state.version; $('person-title').textContent = person ? `Edit ${person.name}` : 'Add a person'; $('person-help').hidden = false; $('person-form').hidden = false; $('person-view').hidden = true; $('person-error').textContent = ''; $('person-fields').replaceChildren();
  const label = node('label', undefined, 'field'); label.append(node('span', 'Full name (required)')); const name = node('input'); name.name = 'full-name'; name.required = true; name.maxLength = 120; name.autocomplete = 'name'; name.value = person?.name || ''; label.append(name); $('person-fields').append(label);
  for (const q of state.questions) {
    const field = node(q.type === 'short' ? 'label' : 'fieldset', undefined, 'field');
    field.append(node(q.type === 'short' ? 'span' : 'legend', q.label));
    const answer = person?.answers[q.id];
    if (q.type === 'short') { const input = node('textarea'); input.name = q.id; input.maxLength = 2000; input.value = typeof answer === 'string' ? answer : ''; input.placeholder = 'Optional'; field.append(input); }
    else {
      const choices = node('div', undefined, 'options');
      for (const option of q.options) { const l = node('label', undefined, 'choice'); const input = node('input'); input.type = q.type === 'multiple' ? 'checkbox' : 'radio'; input.name = q.id; input.value = option; input.checked = Array.isArray(answer) ? answer.includes(option) : answer === option; l.append(input, document.createTextNode(option)); choices.append(l); }
      if (q.type === 'either') { const l = node('label', undefined, 'choice'); const input = node('input'); input.type = 'radio'; input.name = q.id; input.value = ''; input.checked = !q.options.includes(answer); l.append(input, document.createTextNode('No preference')); choices.append(l); }
      field.append(choices);
      if (q.type === 'multiple') {
        const otherLabel = node('label', undefined, 'choice'); const check = node('input'); check.type = 'checkbox'; check.name = `${q.id}-other-enabled`; check.checked = Boolean(person?.otherAnswers?.[q.id]); otherLabel.append(check, document.createTextNode('Other')); choices.append(otherLabel);
        const textLabel = node('label', undefined, 'other-answer'); textLabel.append(node('span', 'Other — please specify')); const text = node('input'); text.type = 'text'; text.name = `${q.id}-other-text`; text.maxLength = 300; text.placeholder = 'Your answer (optional)'; text.value = person?.otherAnswers?.[q.id] || ''; textLabel.append(text); textLabel.hidden = !check.checked; text.disabled = !check.checked;
        check.onchange = () => { textLabel.hidden = !check.checked; text.disabled = !check.checked; if (check.checked) text.focus(); }; field.append(textLabel);
      }
    }
    $('person-fields').append(field);
  }
  if (!$('person-dialog').open) $('person-dialog').showModal();
}
function appendLinkedText(element, text) {
  for (const part of text.split(/(https?:\/\/[^\s]+)/g)) {
    if (/^https?:\/\//.test(part)) { const a = node('a', part); a.href = part; a.target = '_blank'; a.rel = 'noopener noreferrer'; element.append(a); }
    else element.append(document.createTextNode(part));
  }
}
function viewPerson(person) {
  $('person-title').textContent = person.name; $('person-help').hidden = true; $('person-form').hidden = true; $('person-view').hidden = false; $('person-view').replaceChildren();
  const list = node('dl');
  for (const q of state.questions) { const row = node('div', undefined, 'answer'); row.append(node('dt', q.label)); const answer = person.answers[q.id]; const other = q.type === 'multiple' ? person.otherAnswers?.[q.id] : ''; const text = [Array.isArray(answer) ? answer.join(', ') : answer, other ? `Other: ${other}` : ''].filter(Boolean).join('\n'); const dd = node('dd'); appendLinkedText(dd, text || 'No hints yet'); if (!text) dd.className = 'muted'; row.append(dd); list.append(row); }
  const actions = node('div', undefined, 'form-actions'); const button = node('button', 'Edit favorites', 'primary'); button.onclick = () => editPerson(person); actions.append(button); $('person-view').append(list, actions); $('person-dialog').showModal();
}
$('person-form').onsubmit = async (event) => {
  event.preventDefault(); const form = new FormData(event.target); const answers = {}; const otherAnswers = {};
  for (const q of state.questions) answers[q.id] = q.type === 'multiple' ? form.getAll(q.id) : (form.get(q.id) || '').trim();
  for (const q of state.questions) if (q.type === 'multiple' && form.has(`${q.id}-other-enabled`)) { const text = (form.get(`${q.id}-other-text`) || '').trim(); if (text) otherAnswers[q.id] = text; }
  const button = $('save-person'); button.disabled = true; $('person-error').textContent = '';
  try { await api(`/people${editing ? `/${editing.id}` : ''}`, { method: editing ? 'PUT' : 'POST', body: JSON.stringify({ name: form.get('full-name').trim(), answers, otherAnswers, revision: editing?.revision, version: personVersion }) }); await load(); $('person-dialog').close(); toast('Favorites saved.'); }
  catch (e) { $('person-error').textContent = e.message; } finally { button.disabled = false; }
};
function questionEditor(q) {
  const row = node('section', undefined, 'question-editor'); row.dataset.id = q.id;
  const controls = node('div', undefined, 'question-controls');
  const grip = node('button', '⠿', 'question-grip'); grip.type = 'button'; grip.setAttribute('aria-label', 'Drag to reorder question');
  let dragging = false;
  grip.onpointerdown = event => { if (event.button !== 0) return; dragging = true; row.classList.add('dragging'); window.addEventListener('pointermove', moveDrag); window.addEventListener('pointerup', endDrag); window.addEventListener('pointercancel', endDrag); event.preventDefault(); };
  const moveDrag = event => {
    if (!dragging) return;
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('.question-editor');
    if (target && target !== row) { const bounds = target.getBoundingClientRect(); $('question-list').insertBefore(row, event.clientY < bounds.top + bounds.height / 2 ? target : target.nextSibling); }
    const dialog = $('settings-dialog'); const bounds = dialog.getBoundingClientRect();
    if (event.clientY < bounds.top + 60) dialog.scrollTop -= 18;
    if (event.clientY > bounds.bottom - 60) dialog.scrollTop += 18;
  };
  const endDrag = () => { dragging = false; row.classList.remove('dragging'); window.removeEventListener('pointermove', moveDrag); window.removeEventListener('pointerup', endDrag); window.removeEventListener('pointercancel', endDrag); };
  controls.append(grip);
  for (const [text, direction] of [['↑', -1], ['↓', 1]]) { const button = node('button', text, 'question-move'); button.type = 'button'; button.setAttribute('aria-label', direction < 0 ? 'Move question up' : 'Move question down'); button.onclick = () => { const sibling = direction < 0 ? row.previousElementSibling : row.nextElementSibling; if (sibling) { $('question-list').insertBefore(row, direction < 0 ? sibling : sibling.nextSibling); button.focus(); } }; controls.append(button); }
  const label = node('label', 'Question'); const input = node('input'); input.className = 'question-label'; input.value = q.label; input.required = true; input.maxLength = 160; label.append(input);
  const typeLabel = node('label', 'Answer type'); const type = node('select'); type.className = 'question-type';
  for (const [value, text] of [['short', 'Short answer'], ['multiple', 'Multiple choice (choose any)'], ['either', 'Either / or (choose one)']]) { const o = node('option', text); o.value = value; type.append(o); } type.value = q.type; typeLabel.append(type);
  const optionsLabel = node('label', 'Choices — one per line'); const options = node('textarea'); options.className = 'question-options'; options.maxLength = 3000; options.value = (q.options || []).join('\n'); optionsLabel.append(options); optionsLabel.hidden = q.type === 'short';
  type.onchange = () => { optionsLabel.hidden = type.value === 'short'; };
  const remove = node('button', 'Remove', 'remove-question'); remove.type = 'button'; remove.setAttribute('aria-label', 'Remove question'); remove.onclick = () => row.remove(); row.append(controls, label, typeLabel, optionsLabel, remove); $('question-list').append(row);
}
$('settings').onclick = () => { settingsVersion = state.version; $('question-list').replaceChildren(); state.questions.forEach(questionEditor); $('settings-error').textContent = ''; $('settings-dialog').showModal(); };
$('add-question').onclick = () => { questionEditor({ id: crypto.randomUUID(), type: 'short', label: '', options: [] }); $('question-list').lastElementChild.querySelector('input').focus(); };
$('settings-form').onsubmit = async (event) => {
  event.preventDefault(); const button = event.submitter; button.disabled = true; $('settings-error').textContent = '';
  const questions = [...$('question-list').children].map(row => ({ id: row.dataset.id, label: row.querySelector('.question-label').value.trim(), type: row.querySelector('.question-type').value, options: row.querySelector('.question-type').value === 'short' ? [] : row.querySelector('.question-options').value.split('\n').map(s => s.trim()).filter(Boolean) }));
  try { await api('/questions', { method: 'PUT', body: JSON.stringify({ questions, version: settingsVersion }) }); await load(); $('settings-dialog').close(); toast('Questions updated for everyone.'); } catch (e) { $('settings-error').textContent = e.message; } finally { button.disabled = false; }
};
$('login-form').onsubmit = async (event) => { event.preventDefault(); const button = event.submitter; button.disabled = true; $('login-error').textContent = ''; try { await api('/login', { method: 'POST', body: JSON.stringify({ password: $('password').value }) }); $('password').value = ''; await load(); } catch (e) { $('login-error').textContent = e.message; } finally { button.disabled = false; } };
$('logout').onclick = async () => { try { await api('/logout', { method: 'POST' }); locked(); } catch (e) { $('page-error').textContent = e.message; } };
$('add-person').onclick = $('first-person').onclick = () => editPerson(); $('search').oninput = render;
document.querySelectorAll('dialog').forEach(dialog => { dialog.querySelectorAll('.close,.cancel').forEach(b => b.onclick = () => dialog.close()); });
(async () => { try { const session = await api('/session'); if (session.authenticated) await load(); } catch (e) { $('login-error').textContent = e.message; } })();
