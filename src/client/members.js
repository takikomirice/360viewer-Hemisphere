// Keep the roster and candidates confined to the open panel.
function syncMemberControls() {
  const visible = canManage && isEditMode;
  document.getElementById('members-open').hidden = !visible;
  if (!visible) closeMembersPanel();
}

function closeMembersPanel() {
  const panel = document.getElementById('members-panel');
  const wasOpen = panel.open;
  if (wasOpen) panel.close();
  document.getElementById('members-content').replaceChildren();
  document.getElementById('members-actions').replaceChildren();
  if (wasOpen && canManage && isEditMode) {
    document.getElementById('bulk-input-trigger').focus({ preventScroll: true });
  }
}

function openMembersPanel() {
  const panel = document.getElementById('members-panel');
  if (!canManage || !isEditMode || panel.open || !guardHotspotFormOperation('members')) return;
  closeBulkInputDropdown();
  panel.showModal();

  const content = document.getElementById('members-content');
  const actions = document.getElementById('members-actions');
  const scopes = { self: 'edit.manage.self', group: 'edit.manage.sameGroup', all: 'edit.manage.all' };

  function memberText(id, params) {
    return () => I18n.t(id, params);
  }

  let roster;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (typeof text === 'function') I18n.bind(node, text);
    else if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function button(text, handle, primary) {
    const control = element('button', text, primary ? 'member-button member-primary' : 'member-button');
    control.type = 'button';
    control.onclick = () => {
      if (control.isConnected && canManage && isEditMode && panel.open) handle();
    };
    return control;
  }

  function screen(...nodes) {
    content.replaceChildren(...nodes);
    actions.replaceChildren();
    content.scrollTop = 0;
    content.focus({ preventScroll: true });
  }

  function step(title, next) {
    screen(element('h3', title));
    actions.append(button(memberText('edit.manage.cancel'), () => overview()));
    if (next) actions.append(next);
  }

  async function request(method, payload, show, writing = false) {
    // Remove the active button while processing. Discard responses after the panel closes or the user navigates away.
    const pending = element('p', writing ? memberText('edit.manage.saving') : memberText('edit.manage.loading'));
    pending.setAttribute('role', 'status');
    screen(pending);
    const current = () => pending.isConnected && panel.open && canManage && isEditMode;
    let result;
    try {
      result = await runEditRequest(method, payload);
      if (!current()) return;
      if (!result || result.success === false) throw new Error();
      if (writing || method === 'listMembers') {
        if (!result.revision || !Array.isArray(result.members) || !Array.isArray(result.groups)) throw new Error();
        if (method === 'commitMemberImport' && !Number.isInteger(result.added)) throw new Error();
      }
      if (method === 'listClassroomCourses' && !Array.isArray(result.courses) ||
          method === 'listClassroomStudents' && !Array.isArray(result.students)) throw new Error('CLASSROOM_UNAVAILABLE');
      if (method === 'previewMemberImport' && (!result.confirmation ||
          ![result.newEmails, result.existingEmails, result.duplicates, result.invalid].every(Array.isArray))) throw new Error();
    } catch (error) {
      if (!current()) return;
      const code = error && (error.code || error.message);
      if (code === 'CLASSROOM_UNAVAILABLE') {
        screen(element('p', memberText('edit.manage.classroomUnavailable')),
          button(memberText('edit.manage.addByEmail'), () => paste(), true), button(memberText('edit.manage.cancel'), () => overview()));
        return;
      }
      const changed = code === 'ROSTER_CHANGED';
      const message = editRequestGuidance(error) || (changed ? memberText('edit.manage.rosterChanged')
        : writing ? memberText('edit.manage.unconfirmed')
        : memberText('edit.manage.loadFailed'));
      screen(element('p', message), button(memberText('edit.manage.reload'), reload, true));
      return;
    }
    show(result);
  }

  function reload() {
    request('listMembers', {}, result => {
      roster = result;
      overview();
    });
  }

  function update(method, changes, message) {
    request(method, { revision: roster.revision, ...changes }, result => {
      roster = result;
      overview(message);
    }, true);
  }

  function groupName(id) {
    const group = roster.groups.find(item => item.groupId === id);
    if (!group) return I18n.t('edit.manage.noGroup');
    return group.disabled ? I18n.t('edit.manage.suspendedGroup', { name: group.name }) : group.name;
  }

  function groupNameError(value) {
    if (!value) return 'edit.manage.nameRequired';
    if (value.length > 100) return 'edit.manage.nameTooLong';
    if (/^[=+\-@']/.test(value)) return 'edit.manage.namePrefix';
    if (/[\x00-\x1f\x7f]/.test(value)) return 'edit.manage.controlCharacters';
    if (roster.groups.some(group => group.name === value)) return 'edit.manage.nameTaken';
    return '';
  }

  function overview(message) {
    const add = element('div', '', 'member-buttons');
    add.append(button(memberText('edit.manage.addFromClassroom'), courses, true), button(memberText('edit.manage.addByEmail'), () => paste()));
    screen(add);
    if (message) content.prepend(element('p', message));
    const name = element('input');
    bindEditText(name, 'edit.manage.newGroup', 'placeholder');
    bindEditText(name, 'edit.manage.newGroup', 'aria-label');
    name.autocomplete = 'off';
    const reason = element('small');
    reason.id = 'member-group-name-error';
    reason.setAttribute('aria-live', 'polite');
    name.setAttribute('aria-describedby', reason.id);
    const create = button(memberText('edit.manage.create'), () => update('updateGroup', { name: name.value.trim() }, memberText('edit.manage.created')));
    create.disabled = true;
    name.oninput = () => {
      const error = groupNameError(name.value.trim());
      bindEditText(reason, error);
      name.setAttribute('aria-invalid', String(!!error));
      create.disabled = !!error;
    };
    const form = element('div', '', 'member-row');
    form.append(name, create);
    const groupForm = element('div');
    groupForm.append(form, reason);
    const groups = element('div');
    for (const group of roster.groups) {
      const row = element('div', '', 'member-row');
      row.append(element('div', () => groupName(group.groupId)), button(group.disabled ? memberText('edit.manage.resume') : memberText('edit.manage.stop'), () =>
        update('updateGroup', { groupId: group.groupId, disabled: !group.disabled },
          group.disabled ? memberText('edit.manage.groupResumed') : memberText('edit.manage.groupStopped'))));
      groups.append(row);
    }
    content.append(element('h3', memberText('edit.manage.groups')), groupForm, groups,
      element('h3', memberText('edit.manage.editorCount', { count: roster.members.length })));
    const members = element('div');
    for (const member of roster.members) {
      const row = element('div', '', 'member-row');
      const info = element('div');
      info.append(element('span', member.email), element('small', () => [
        groupName(member.groupId), I18n.t(scopes[member.scope]), member.disabled && I18n.t('edit.manage.suspended')
      ].filter(Boolean).join(' · ')));
      row.append(info, button(memberText('edit.manage.memberSettings'), () => settings(member)), button(member.disabled ? memberText('edit.manage.resume') : memberText('edit.manage.stop'), () =>
        update('updateMember', { memberId: member.memberId, disabled: !member.disabled },
          member.disabled ? memberText('edit.manage.resumed') : memberText('edit.manage.stopped'))));
      members.append(row);
    }
    content.append(members);
  }

  function courses() {
    request('listClassroomCourses', {}, ({ courses }) => {
      step(memberText('edit.manage.courses'));
      if (!courses.length) content.append(element('p', memberText('edit.manage.noCourses')), button(memberText('edit.manage.addByEmail'), () => paste()));
      for (const course of courses) {
        const title = () => [course.name || I18n.t('edit.manage.untitled'), course.section].filter(Boolean).join(' · ');
        content.append(button(title, () => request('listClassroomStudents', { courseId: course.id },
          result => students(course.id, title, result.students))));
      }
    });
  }

  function students(courseId, title, candidates) {
    const inputs = [];
    const next = button(memberText('edit.manage.groupAndScope'), () => {
      const students = inputs.filter(({ input }) => input.checked).map(({ id, email }) => ({ id, email }));
      settings({ courseId, students }, title);
    }, true);
    step(title, next);
    const count = element('span');
    count.setAttribute('role', 'status');
    const all = element('input');
    all.type = 'checkbox';
    const check = element('label');
    check.append(all, element('span', memberText('edit.manage.selectAll')));
    const header = element('div', '', 'member-row');
    header.append(check, count);
    const list = element('div');
    content.append(header, list);
    function refresh() {
      const size = inputs.filter(({ input }) => input.checked).length;
      I18n.bind(count, memberText('edit.manage.selected', { count: size }));
      next.disabled = !size;
      all.checked = size > 0 && size === inputs.length;
      all.indeterminate = size > 0 && !all.checked;
    }
    for (const item of candidates) {
      const row = element('div', '', 'member-row');
      const input = element('input');
      input.type = 'checkbox';
      input.onchange = refresh;
      input.disabled = !!item.unsupported;
      if (!input.disabled) inputs.push({ input, id: item.id, email: item.email });
      const label = element('label');
      const name = element('span');
      name.append(element('span', item.name || memberText('edit.manage.noName')));
      label.append(input, name);
      if (input.disabled) label.append(element('small', memberText('edit.manage.unsupported')));
      const reveal = button(memberText('edit.manage.reveal'), () => {
        const visible = reveal.getAttribute('aria-expanded') === 'true';
        if (visible) name.lastElementChild.remove();
        else name.append(element('small', item.email));
        bindEditText(reveal, visible ? 'edit.manage.reveal' : 'edit.manage.hide');
        reveal.setAttribute('aria-expanded', String(!visible));
      });
      reveal.classList.add('member-disclose');
      reveal.setAttribute('aria-expanded', 'false');
      row.append(label, reveal);
      list.append(row);
    }
    all.disabled = !inputs.length;
    if (!candidates.length) list.append(element('p', memberText('edit.manage.empty')));
    all.onchange = () => {
      inputs.forEach(({ input }) => { input.checked = all.checked; });
      refresh();
    };
    refresh();
  }

  function paste() {
    const input = element('textarea');
    input.rows = 6;
    input.autocomplete = 'off';
    input.spellcheck = false;
    bindEditText(input, 'edit.manage.email', 'aria-label');
    const emails = () => input.value.split(/[\s,;、，]+/).filter(Boolean);
    const next = button(memberText('edit.manage.groupAndScope'), () => settings({ emails: emails() }), true);
    next.disabled = true;
    input.oninput = () => { next.disabled = !emails().length; };
    step(memberText('edit.manage.paste'), next);
    content.append(element('p', memberText('edit.manage.separators')), input);
  }

  function settings(source, title) {
    const group = element('select');
    bindEditText(group, 'edit.manage.group', 'aria-label');
    for (const id of ['', ...roster.groups.map(item => item.groupId)]) {
      const option = new Option('', id);
      I18n.bind(option, () => groupName(id));
      group.add(option);
    }
    group.value = source.groupId || '';
    const scope = element('select');
    bindEditText(scope, 'edit.manage.scope', 'aria-label');
    for (const [value, id] of Object.entries(scopes)) {
      const option = new Option('', value);
      bindEditText(option, id);
      scope.add(option);
    }
    scope.value = source.scope || 'self';
    const next = button(source.memberId ? memberText('edit.manage.save') : memberText('edit.manage.review'), () => {
      const access = { groupId: group.value, scope: scope.value };
      if (source.memberId) {
        update('updateMember', { memberId: source.memberId, ...access }, memberText('edit.manage.updated'));
      } else {
        const payload = { ...source, ...access };
        request('previewMemberImport', payload, plan => confirmImport(payload, plan, title));
      }
    }, true);
    step(memberText('edit.manage.assign'), next);
    content.append(element('p', source.email || title || memberText('edit.manage.addByEmail')),
      element('span', memberText('edit.manage.group')), group, element('span', memberText('edit.manage.canEdit')), scope,
      element('p', memberText('edit.manage.scopeHint')));
  }

  function confirmImport(payload, plan, title) {
    const count = plan.newEmails.length;
    const submit = button(memberText('edit.manage.register', { count }), () => {
      request('commitMemberImport', { ...payload, confirmation: plan.confirmation }, result => {
        roster = result;
        overview(memberText('edit.manage.registered', { count: result.added }));
      }, true);
    }, true);
    submit.disabled = !count;
    step(memberText('edit.manage.planned', { count }), submit);
    content.append(element('p', () => [
      title && title(), groupName(plan.groupId), I18n.t(scopes[plan.scope])
    ].filter(Boolean).join(' · ')));
    if (title) content.append(element('p', memberText('edit.manage.manualImport')));
    content.append(element('p', memberText('edit.manage.existingUnchanged')));
    for (const [id, values] of [
      ['edit.manage.newEmails', plan.newEmails], ['edit.manage.existingEmails', plan.existingEmails],
      ['edit.manage.duplicates', plan.duplicates], ['edit.manage.invalid', plan.invalid]
    ]) {
      if (!values.length) continue;
      const details = element('details');
      details.append(element('summary', memberText(id, { count: values.length })));
      for (const value of values) details.append(element('p', value));
      content.append(details);
    }
  }

  reload();
}
