const HOTSPOT_OWNER_HEADERS = ['hotspotId', 'memberId', 'groupIdAtCreation'];

/** 設置・移行済みの非公開シートだけを使う。欠落時の再作成や作者の推定はしない。 */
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

/** 非表示行や別シーンも含めて数える。同じIDの別作品へ権限を引き継がせない。 */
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
  // requireAction_ が操作者の班の存在・有効性を確認済み。
  return actor.scope === 'group' && !!actor.groupId &&
    actor.groupId === owner.groupIdAtCreation && actor.groupId === owner.groupId;
}

/** シーンの絞り込み前に、全info行と所有記録・現在の名簿を一括照合する。 */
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

/** ロック内で、スキーマ補修や添付作成より先にID・格納先・権限を照合する。 */
function findEditableHotspot_(ss, sheet, actor, fileId, id) {
  const lastRow = hasReadableInfoSheetSchema_(sheet) ? sheet.getLastRow() : 0;
  const rows = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, INFO_HEADERS.length).getValues() : [];
  const index = rows.findIndex(row => String(row[ID_COL_INDEX]) === id && String(row[1]) === fileId);
  // 本人の編集権限は有効。対象の有無や作者を区別できない応答にする。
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
 * 呼出側のロック内で実行。画像削除前は重複IDを無効化し、削除後は孤立した記録を整理する。
 * 残存する一意な作品の記録を上書きしないので、中断時は同じ処理を再実行できる。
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
