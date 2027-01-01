const HOTSPOT_OWNER_HEADERS = ['hotspotId', 'memberId', 'groupIdAtCreation'];

/** Use only the private sheet created during setup or migration. Never recreate a missing sheet or infer authorship. */
function readHotspotOwners_(ss) {
  try {
    const sheet = ss.getSheetByName('hotspotOwners');
    const header = HOTSPOT_OWNER_HEADERS;
    const height = sheet && sheet.getLastRow();
    checkMemberRoster_(height && sheet.getLastColumn() === header.length);
    const range = sheet.getRange(1, 1, height, header.length);
    const [keys, ...rows] = range.getValues();
    checkMemberRoster_(header.every((key, i) => keys[i] === key) && rows.length === height - 1 &&
      !range.getFormulas().some(row => row.some(Boolean)));
    return { sheet, rows };
  } catch (error) {
    throw new Error('ROSTER_CHANGED');
  }
}

/** Count hidden rows and other scenes too. Prevent permissions from carrying over to different work with the same ID. */
function hotspotIdCounts_(ids) {
  const counts = new Map();
  for (const id of ids) {
    const key = String(id || '').trim();
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

function canEditHotspot_(actor, owner) {
  if (actor.role === 'owner') return true;
  if (actor.role !== 'editor' || !owner || owner.memberId === 'owner') return false;
  if (actor.memberId === owner.memberId || actor.scope === 'all') return true;
  // requireAction_ has already confirmed that the user's group exists and is active.
  return actor.scope === 'group' && !!actor.groupId &&
    actor.groupId === owner.groupIdAtCreation && actor.groupId === owner.groupId;
}

/** Check all info rows against ownership records and the current roster in bulk before filtering by scene. */
function editableHotspotIds_(ss, actor, info) {
  const ids = info.map(row => row[ID_COL_INDEX]);
  if (actor.role === 'owner') return new Set(ids.map(String).filter(Boolean));
  const { rows } = readHotspotOwners_(ss);
  const roster = readMemberRoster_(ss);
  const members = new Map(roster.members.map(member => [member.memberId, member]));
  const groups = new Set(roster.groups.map(group => group.groupId));
  const infoCounts = hotspotIdCounts_(ids);
  const ownerCounts = hotspotIdCounts_(rows.map(row => row[0]));
  const editable = new Set();
  for (const [id, memberId, groupIdAtCreation] of rows) {
    const member = members.get(memberId);
    if (!validRosterId_(id) || infoCounts.get(id) !== 1 || ownerCounts.get(id) !== 1 ||
        !member || (groupIdAtCreation !== '' && !groups.has(groupIdAtCreation))) continue;
    if (canEditHotspot_(actor, { memberId, groupIdAtCreation, groupId: member.groupId })) editable.add(id);
  }
  return editable;
}

/** Under the lock, verify IDs, storage locations and permissions before repairing the schema or creating attachments. */
function findEditableHotspot_(ss, sheet, actor, fileId, id) {
  const lastRow = hasReadableInfoSheetSchema_(sheet) ? sheet.getLastRow() : 0;
  const rows = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, INFO_HEADERS.length).getValues() : [];
  const index = rows.findIndex(row => String(row[ID_COL_INDEX]) === id && String(row[1]) === fileId);
  // The user still has edit access. Avoid disclosing whether the target exists or who created it.
  if (actor.role !== 'owner' && (index < 0 || !editableHotspotIds_(ss, actor, rows).has(id))) {
    throw new Error('HOTSPOT_UNAVAILABLE');
  }
  if (index < 0) return null;
  return {
    rowNumber: index + 2,
    row: rows[index],
    duplicate: rows.some((row, i) => i !== index && String(row[ID_COL_INDEX]).trim() === id.trim())
  };
}

function readHotspotIds_(sheet) {
  if (!sheet || sheet.getLastRow() <= 1) return [];
  return sheet.getRange(2, ID_COL_INDEX + 1, sheet.getLastRow() - 1, 1).getValues()
    .map(row => String(row[0] || '').trim());
}

/**
 * Run under the caller's lock. Invalidate duplicate IDs before deleting the image and clean up orphan records afterward.
 * Retries after interruption are safe because records for surviving unique items remain untouched.
 */
function pruneHotspotOwners_(ss, onlyId) {
  const info = ss.getSheetByName(INFO_SHEET_NAME);
  if (!hasReadableInfoSheetSchema_(info)) throw new Error('ROSTER_CHANGED');
  const counts = hotspotIdCounts_(readHotspotIds_(info));
  const { sheet, rows } = readHotspotOwners_(ss);
  for (let i = rows.length - 1; i >= 0; i--) {
    const id = String(rows[i][0]).trim();
    if (onlyId !== undefined && id !== onlyId.trim()) continue;
    if (counts.get(id) !== 1) sheet.deleteRow(i + 2);
  }
  SpreadsheetApp.flush();
}
