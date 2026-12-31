// 名簿と候補は開いているパネルの中だけで扱う。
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
  const scopes = { self: '自分のみ', group: '自分と同じ班', all: '編集者全員' };
  let roster;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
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
    actions.append(button('取消', () => overview()));
    if (next) actions.append(next);
  }

  async function request(method, payload, show, writing = false) {
    // 操作中は同じボタンを残さない。閉じた後や別画面への遷移後は応答を破棄する。
    const pending = element('p', writing ? '保存しています…' : '読み込んでいます…');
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
      const code = String(error && (error.code || error.message) || error);
      if (code.includes('CLASSROOM_UNAVAILABLE')) {
        screen(element('p', 'Classroomを利用できません。メールアドレスを貼り付けて追加できます。'),
          button('メールで追加', () => paste(), true), button('取消', () => overview()));
        return;
      }
      const changed = code.includes('ROSTER_CHANGED');
      const message = changed ? '名簿や候補が変わった可能性があります。名簿を再読込して再確認してください。'
        : writing ? '保存結果を確認できません。名簿を再読込して、反映されたか確認してください。'
        : '読み込めませんでした。名簿を再読込してやり直してください。';
      screen(element('p', message), button('名簿を再読込', reload, true));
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
    return group ? group.name + (group.disabled ? '（班停止中）' : '') : '班なし';
  }

  function groupNameError(value) {
    if (!value) return '班名を入力してください。';
    if (value.length > 100) return '班名は100文字以内で入力してください。';
    if (/^[=+\-@']/.test(value)) return "班名の先頭に = + - @ ' は使えません。";
    if (/[\x00-\x1f\x7f]/.test(value)) return 'タブなどの制御文字は使えません。';
    if (roster.groups.some(group => group.name === value)) return '同じ名前の班がすでにあります。';
    return '';
  }

  function overview(message) {
    const add = element('div', '', 'member-buttons');
    add.append(button('Classroomから追加', courses, true), button('メールで追加', () => paste()));
    screen(add);
    if (message) content.prepend(element('p', message));
    const name = element('input');
    name.placeholder = '新しい班名';
    name.setAttribute('aria-label', name.placeholder);
    name.autocomplete = 'off';
    const reason = element('small');
    reason.id = 'member-group-name-error';
    reason.setAttribute('aria-live', 'polite');
    name.setAttribute('aria-describedby', reason.id);
    const create = button('班を作成', () => update('updateGroup', { name: name.value.trim() }, '班を作成しました。'));
    create.disabled = true;
    name.oninput = () => {
      const error = groupNameError(name.value.trim());
      reason.textContent = error;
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
      row.append(element('div', groupName(group.groupId)), button(group.disabled ? '再開' : '停止', () =>
        update('updateGroup', { groupId: group.groupId, disabled: !group.disabled },
          group.disabled ? '班を再開しました。個人の停止は継続します。' : '班を停止しました。')));
      groups.append(row);
    }
    content.append(element('h3', '班'), groupForm, groups, element('h3', '編集者 ' + roster.members.length + '人'));
    const members = element('div');
    for (const member of roster.members) {
      const row = element('div', '', 'member-row');
      const info = element('div');
      info.append(element('span', member.email), element('small', groupName(member.groupId) + ' · ' + scopes[member.scope] +
        (member.disabled ? ' · 個人停止中' : '')));
      row.append(info, button('設定', () => settings(member)), button(member.disabled ? '再開' : '停止', () =>
        update('updateMember', { memberId: member.memberId, disabled: !member.disabled },
          member.disabled ? '個人の停止を解除しました。' : '個人の編集を停止しました。')));
      members.append(row);
    }
    content.append(members);
  }

  function courses() {
    request('listClassroomCourses', {}, ({ courses }) => {
      step('クラスとセクションを選択');
      if (!courses.length) content.append(element('p', '担当クラスがありません。'), button('メールで追加', () => paste()));
      for (const course of courses) {
        const title = [course.name || 'クラス名なし', course.section].filter(Boolean).join(' · ');
        content.append(button(title, () => request('listClassroomStudents', { courseId: course.id },
          result => students(course.id, title, result.students))));
      }
    });
  }

  function students(courseId, title, candidates) {
    const inputs = [];
    const next = button('班と範囲へ', () => {
      const students = inputs.filter(({ input }) => input.checked).map(({ id, email }) => ({ id, email }));
      settings({ courseId, students }, title);
    }, true);
    step(title, next);
    const count = element('span');
    count.setAttribute('role', 'status');
    const all = element('input');
    all.type = 'checkbox';
    const check = element('label');
    check.append(all, '全選択');
    const header = element('div', '', 'member-row');
    header.append(check, count);
    const list = element('div');
    content.append(header, list);
    function refresh() {
      const size = inputs.filter(({ input }) => input.checked).length;
      count.textContent = size + '人を選択';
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
      const name = element('span', item.name || '氏名なし');
      label.append(input, name);
      if (input.disabled) label.append(element('small', 'このメールアドレスの形式は登録できません。'));
      const reveal = button('メールを表示', () => {
        const visible = !!name.lastElementChild;
        if (visible) name.lastElementChild.remove();
        else name.append(element('small', item.email));
        reveal.textContent = visible ? 'メールを表示' : 'メールを隠す';
        reveal.setAttribute('aria-expanded', String(!visible));
      });
      reveal.classList.add('member-disclose');
      reveal.setAttribute('aria-expanded', 'false');
      row.append(label, reveal);
      list.append(row);
    }
    all.disabled = !inputs.length;
    if (!candidates.length) list.append(element('p', 'このクラスに生徒はいません。'));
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
    input.setAttribute('aria-label', 'メールアドレス');
    const emails = () => input.value.split(/[\s,;、，]+/).filter(Boolean);
    const next = button('班と範囲へ', () => settings({ emails: emails() }), true);
    next.disabled = true;
    input.oninput = () => { next.disabled = !emails().length; };
    step('メールアドレスを貼り付け', next);
    content.append(element('p', '改行、空白、カンマで区切って入力できます。'), input);
  }

  function settings(source, title) {
    const group = element('select');
    group.setAttribute('aria-label', '所属する班');
    group.add(new Option('班なし', ''));
    for (const item of roster.groups) group.add(new Option(groupName(item.groupId), item.groupId));
    group.value = source.groupId || '';
    const scope = element('select');
    scope.setAttribute('aria-label', '編集範囲');
    for (const [value, text] of Object.entries(scopes)) scope.add(new Option(text, value));
    scope.value = source.scope || 'self';
    const next = button(source.memberId ? '変更を保存' : '追加内容を確認', () => {
      const access = { groupId: group.value, scope: scope.value };
      if (source.memberId) {
        update('updateMember', { memberId: source.memberId, ...access }, '班と編集範囲を変更しました。');
      } else {
        const payload = { ...source, ...access };
        request('previewMemberImport', payload, plan => confirmImport(payload, plan, title));
      }
    }, true);
    step('班と編集範囲', next);
    content.append(element('p', source.email || title || 'メールで追加'),
      '所属する班', group, '編集できるスポット', scope,
      element('p', '管理者のスポットは対象外です。班なしで「自分と同じ班」を選ぶと、自分のスポットだけを編集できます。'));
  }

  function confirmImport(payload, plan, title) {
    const count = plan.newEmails.length;
    const submit = button(count + '人を登録', () => {
      request('commitMemberImport', { ...payload, confirmation: plan.confirmation }, result => {
        roster = result;
        overview(result.added + '人を登録しました。');
      }, true);
    }, true);
    submit.disabled = !count;
    step('追加予定 ' + count + '人', submit);
    content.append(element('p', [title, groupName(plan.groupId), scopes[plan.scope]].filter(Boolean).join(' · ')));
    if (title) content.append(element('p', 'Classroomからの手動取込です。退会や転校は自動同期されません。必要に応じて編集を停止してください。'));
    content.append(element('p', '登録済みの人の停止状態・班・編集範囲は変わりません。'));
    for (const [label, values, unit] of [['登録先', plan.newEmails, '人'], ['登録済み', plan.existingEmails, '人'],
      ['重複', plan.duplicates, '件'], ['無効', plan.invalid, '件']]) {
      if (!values.length) continue;
      const details = element('details');
      details.append(element('summary', label + ' ' + values.length + unit + 'のメールアドレス'));
      for (const value of values) details.append(element('p', value));
      content.append(details);
    }
  }

  reload();
}
