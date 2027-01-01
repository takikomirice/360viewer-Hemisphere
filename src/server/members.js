// Store only in the private parent spreadsheet. Use row numbers only from the read immediately before a write.
const MEMBER_ROSTER_HEADERS = {
  groups: ['groupId', 'name', 'disabled'],
  members: ['memberId', 'email', 'groupId', 'scope', 'disabled']
};

function checkMemberRoster_(condition) {
  if (!condition) throw new Error('ROSTER_CHANGED');
}

// Setup and migration only. The caller must verify the installer and hold one lock throughout initialization.
function createMemberRoster_(ss) {
  let file;
  try {
    file = Drive.Files.get(ss.getId(), { fields: 'ownedByMe,shared' });
  } catch (error) {
    throw new Error('OWNER_ONLY');
  }
  if (!file || file.ownedByMe !== true || file.shared !== false) throw new Error('OWNER_ONLY');
  const names = Object.keys(MEMBER_ROSTER_HEADERS);
  // If either sheet has entries, check for missing data instead of creating an empty replacement sheet.
  for (const name of names) {
    const sheet = ss.getSheetByName(name);
    if (sheet && sheet.getLastRow() > 1) return readMemberRoster_(ss);
  }
  for (const name of names) {
    const sheet = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sheet.getLastRow() === 0) {
      const header = MEMBER_ROSTER_HEADERS[name];
      sheet.getRange(1, 1, 1, header.length).setValues([header]);
    }
  }
  return readMemberRoster_(ss);
}

function rosterEmail_(value) {
  const email = typeof value === 'string' && normalizeMemberEmail_(value);
  return email && email.length <= 254 && !/^[=+\-@']|[\x00-\x1f\x7f]/.test(email) ? email : '';
}

function validRosterId_(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,127}$/.test(id) && id !== 'owner';
}

function validRosterGroupName_(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 100 &&
    name.trim() === name && !/^[=+\-@']|[\x00-\x1f\x7f]/.test(name);
}

function checkRosterAccess_(groupIds, groupId, scope) {
  checkMemberRoster_((groupId === '' || groupIds.has(groupId)) && ['self', 'group', 'all'].includes(scope));
}

function readRosterRows_(ss, name) {
  const header = MEMBER_ROSTER_HEADERS[name];
  let rows, formulas;
  try {
    const sheet = ss.getSheetByName(name);
    if (sheet) {
      const range = sheet.getDataRange();
      rows = range.getValues();
      formulas = range.getFormulas();
    }
  } catch (error) {
    // Distinguish read failures from confirmed missing or inconsistent roster data.
    throw new Error('ACCESS_CHECK_FAILED');
  }
  checkMemberRoster_(rows && formulas);
  checkMemberRoster_(rows.length && rows[0].length === header.length &&
    header.every((key, i) => key === rows[0][i]));
  checkMemberRoster_(!formulas.some(row => row.some(Boolean)));
  return rows.slice(1);
}

function readMemberRoster_(ss) {
  try {
    const groupIds = new Set();
    const groups = readRosterRows_(ss, 'groups').map(([groupId, name, disabled]) => {
      checkMemberRoster_(validRosterId_(groupId) && !groupIds.has(groupId) &&
        validRosterGroupName_(name) && typeof disabled === 'boolean');
      groupIds.add(groupId);
      return { groupId, name, disabled };
    });
    const memberIds = new Set();
    const emails = new Set();
    const members = readRosterRows_(ss, 'members').map(([memberId, value, groupId, scope, disabled]) => {
      const email = rosterEmail_(value);
      checkMemberRoster_(validRosterId_(memberId) && !memberIds.has(memberId) &&
        email && !emails.has(email) && typeof disabled === 'boolean');
      checkRosterAccess_(groupIds, groupId, scope);
      memberIds.add(memberId);
      emails.add(email);
      return { memberId, email, groupId, scope, disabled };
    });
    return { members, groups };
  } catch (error) {
    if (error && error.message === 'ACCESS_CHECK_FAILED') throw error;
    throw new Error('ROSTER_CHANGED');
  }
}

// Use only to detect conflicts with the displayed data. Never treat this as proof of identity or access.
function rosterRevision_(value) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, JSON.stringify(value), Utilities.Charset.UTF_8));
}

function rosterSnapshot_(roster) {
  return { members: roster.members, groups: roster.groups, revision: rosterRevision_(roster) };
}

function listMembers(payload) {
  requireAction_('members.manage', payload);
  return rosterSnapshot_(readMemberRoster_(getTourSpreadsheet_()));
}

function changeMemberRoster_(payload, change) {
  requireAction_('members.manage', payload);
  const lock = acquireLock_();
  try {
    requireAction_('members.manage', payload);
    const ss = getTourSpreadsheet_();
    const roster = readMemberRoster_(ss);
    const result = change(ss, roster);
    return Object.assign(rosterSnapshot_(readMemberRoster_(ss)), result);
  } finally {
    lock.releaseLock();
  }
}

function writeRosterRows_(ss, name, row, column, values) {
  try {
    const sheet = ss.getSheetByName(name);
    try {
      // Store group names as text even if they resemble numbers or dates.
      if (name === 'groups') sheet.getRange(row, 2).setNumberFormat('@');
      sheet.getRange(row, column, values.length, values[0].length).setValues(values);
    } finally {
      SpreadsheetApp.flush();
    }
  } catch (error) {
    // Avoid repeating a write after a lost response. Have the UI reload the list to verify the result.
    readMemberRoster_(ss);
    throw new Error('ROSTER_CHANGED');
  }
}

function updateMember(payload) {
  return changeMemberRoster_(payload, (ss, roster) => {
    checkMemberRoster_(payload.revision === rosterRevision_(roster) &&
      payload.role === undefined && payload.email === undefined);
    checkMemberRoster_(payload.disabled === undefined ||
      (payload.scope === undefined && payload.groupId === undefined));
    const index = roster.members.findIndex(member => member.memberId === payload.memberId);
    checkMemberRoster_(index >= 0);
    const current = roster.members[index];
    const { groupId = current.groupId, scope = current.scope, disabled = current.disabled } = payload;
    checkRosterAccess_(new Set(roster.groups.map(g => g.groupId)), groupId, scope);
    checkMemberRoster_(typeof disabled === 'boolean');
    writeRosterRows_(ss, 'members', index + 2, 3, [[groupId, scope, disabled]]);
  });
}

function updateGroup(payload) {
  return changeMemberRoster_(payload, (ss, roster) => {
    checkMemberRoster_(payload.revision === rosterRevision_(roster));
    if (payload.groupId === undefined) {
      checkMemberRoster_(validRosterGroupName_(payload.name) && payload.disabled === undefined);
      const groupId = Utilities.getUuid();
      checkMemberRoster_(validRosterId_(groupId) && !roster.groups.some(g => g.groupId === groupId));
      writeRosterRows_(ss, 'groups', roster.groups.length + 2, 1, [[groupId, payload.name, false]]);
      return;
    }
    checkMemberRoster_(payload.disabled === undefined || payload.name === undefined);
    const index = roster.groups.findIndex(group => group.groupId === payload.groupId);
    checkMemberRoster_(index >= 0);
    const current = roster.groups[index];
    const { name = current.name, disabled = current.disabled } = payload;
    checkMemberRoster_(validRosterGroupName_(name) && typeof disabled === 'boolean');
    writeRosterRows_(ss, 'groups', index + 2, 2, [[name, disabled]]);
  });
}

function memberImportPlan_(payload, roster) {
  const { groupId = '', scope = 'self', courseId, students } = payload;
  checkRosterAccess_(new Set(roster.groups.map(g => g.groupId)), groupId, scope);
  checkMemberRoster_(payload.role === undefined);

  let emails = payload.emails;
  let selection = null;
  if (courseId !== undefined || students !== undefined) {
    checkMemberRoster_(emails === undefined && typeof courseId === 'string' && courseId && Array.isArray(students));
    emails = verifiedClassroomEmails_(payload);
    selection = [courseId, students.map(student => [student.id, student.email])];
  }
  checkMemberRoster_(Array.isArray(emails));

  // Count the installer as registered only after members.manage confirms their identity.
  let installer;
  try {
    installer = rosterEmail_(Session.getActiveUser().getEmail());
  } catch (error) {
    throw new Error('IDENTITY_UNAVAILABLE');
  }
  if (!installer) throw new Error('IDENTITY_UNAVAILABLE');
  const registered = new Set(roster.members.map(m => m.email));
  registered.add(installer);
  const seen = new Set();
  const plan = { newEmails: [], existingEmails: [], duplicates: [], invalid: [], groupId, scope };
  for (const value of emails) {
    checkMemberRoster_(typeof value === 'string');
    const email = rosterEmail_(value);
    if (!email) plan.invalid.push(value);
    else if (seen.has(email)) plan.duplicates.push(email);
    else {
      seen.add(email);
      if (registered.has(email)) plan.existingEmails.push(email);
      else plan.newEmails.push(email);
    }
  }
  plan.confirmation = rosterRevision_([roster, selection, plan]);
  return plan;
}

function previewMemberImport(payload) {
  requireAction_('members.manage', payload);
  return memberImportPlan_(payload, readMemberRoster_(getTourSpreadsheet_()));
}

function commitMemberImport(payload) {
  return changeMemberRoster_(payload, (ss, roster) => {
    const plan = memberImportPlan_(payload, roster);
    checkMemberRoster_(payload.confirmation === plan.confirmation);
    const ids = new Set(roster.members.map(member => member.memberId));
    const rows = plan.newEmails.map(email => {
      const memberId = Utilities.getUuid();
      checkMemberRoster_(validRosterId_(memberId) && !ids.has(memberId));
      ids.add(memberId);
      return [memberId, email, plan.groupId, plan.scope, false];
    });
    if (rows.length) writeRosterRows_(ss, 'members', roster.members.length + 2, 1, rows);
    return { added: rows.length };
  });
}
