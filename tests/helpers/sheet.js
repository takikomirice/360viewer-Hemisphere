function cloneCell(value) {
  return value instanceof Date ? new Date(value.getTime()) : value;
}

function cellValue(cell) {
  return cell && typeof cell === 'object' && Object.prototype.hasOwnProperty.call(cell, 'formula')
    ? cell.value
    : (typeof cell === 'string' && cell.startsWith("'=")
        ? cell.slice(1)
        : (typeof cell === 'string' && cell.startsWith('=') ? '' : cell));
}

function storedCell(value, previous) {
  return typeof value === 'string' && value.startsWith('=')
    ? {
        value: previous && typeof previous === 'object' && previous.formula === value ? previous.value : '',
        formula: value
      }
    : cloneCell(value);
}

function createSheet(name, initialRows = []) {
  const rows = initialRows.map((row) => row.map(cloneCell));
  const getValuesCalls = [];
  const setValuesCalls = [];
  const setValueCalls = [];
  const clearContentCalls = [];
  const dataValidationCalls = [];
  const columnWidthCalls = [];
  let frozenRows = 0;

  function ensureCell(rowIndex, colIndex) {
    while (rows.length <= rowIndex) rows.push([]);
    while (rows[rowIndex].length <= colIndex) rows[rowIndex].push('');
  }

  function makeRange(row, col, numRows = 1, numCols = 1) {
    const rowIndex = row - 1;
    const colIndex = col - 1;
    return {
      getValues() {
        getValuesCalls.push({ row, col, numRows, numCols });
        return Array.from({ length: numRows }, (_, rowOffset) =>
          Array.from({ length: numCols }, (_, colOffset) => {
            const sourceRow = rows[rowIndex + rowOffset] || [];
            const value = sourceRow[colIndex + colOffset];
            return value === undefined ? '' : cloneCell(cellValue(value));
          })
        );
      },
      getFormulas() {
        return Array.from({ length: numRows }, (_, rowOffset) =>
          Array.from({ length: numCols }, (_, colOffset) => {
            const sourceRow = rows[rowIndex + rowOffset] || [];
            const value = sourceRow[colIndex + colOffset];
            if (value && typeof value === 'object' && value.formula) return value.formula;
            return typeof value === 'string' && value.startsWith('=') ? value : '';
          })
        );
      },
      setValue(value) {
        setValueCalls.push({ row, col, value });
        ensureCell(rowIndex, colIndex);
        rows[rowIndex][colIndex] = storedCell(value, rows[rowIndex][colIndex]);
        return this;
      },
      setValues(values) {
        setValuesCalls.push({
          row,
          col,
          numRows,
          numCols,
          values: values.map((sourceRow) => sourceRow.map(cloneCell))
        });
        values.forEach((sourceRow, rowOffset) => {
          sourceRow.forEach((value, colOffset) => {
            ensureCell(rowIndex + rowOffset, colIndex + colOffset);
            const previous = rows[rowIndex + rowOffset][colIndex + colOffset];
            rows[rowIndex + rowOffset][colIndex + colOffset] = storedCell(value, previous);
          });
        });
        return this;
      },
      clearContent() {
        clearContentCalls.push({ row, col, numRows, numCols });
        for (let rowOffset = 0; rowOffset < numRows; rowOffset++) {
          for (let colOffset = 0; colOffset < numCols; colOffset++) {
            ensureCell(rowIndex + rowOffset, colIndex + colOffset);
            rows[rowIndex + rowOffset][colIndex + colOffset] = '';
          }
        }
        return this;
      },
      setFontWeight() { return this; },
      setBackground() { return this; },
      setDataValidation(rule) {
        dataValidationCalls.push({ row, col, numRows, numCols, rule });
        return this;
      },
      setNumberFormat() { return this; }
    };
  }

  return {
    __rows: rows,
    __name: name,
    __getValuesCalls: getValuesCalls,
    __setValuesCalls: setValuesCalls,
    __setValueCalls: setValueCalls,
    __clearContentCalls: clearContentCalls,
    __dataValidationCalls: dataValidationCalls,
    __columnWidthCalls: columnWidthCalls,
    get __frozenRows() { return frozenRows; },
    getName() { return this.__name; },
    setName(nextName) { this.__name = nextName; return this; },
    getLastRow() {
      for (let i = rows.length - 1; i >= 0; i--) {
        if (rows[i].some((cell) => cell !== '' && cell !== null && cell !== undefined)) return i + 1;
      }
      return 0;
    },
    getLastColumn() {
      let lastColumn = 0;
      rows.forEach((row) => {
        for (let i = row.length - 1; i >= 0; i--) {
          if (row[i] !== '' && row[i] !== null && row[i] !== undefined) {
            lastColumn = Math.max(lastColumn, i + 1);
            break;
          }
        }
      });
      return lastColumn;
    },
    getDataRange() { return makeRange(1, 1, this.getLastRow(), this.getLastColumn()); },
    getMaxRows() { return Math.max(rows.length, 100); },
    getRange(row, col, numRows, numCols) { return makeRange(row, col, numRows, numCols); },
    appendRow(row) { rows.push(row.map(cloneCell)); return this; },
    insertColumnAfter(afterPosition) {
      rows.forEach((row) => row.splice(afterPosition, 0, ''));
      return this;
    },
    insertColumnsAfter(afterPosition, howMany) {
      rows.forEach((row) => row.splice(afterPosition, 0, ...Array(howMany).fill('')));
      return this;
    },
    deleteRows(startRow, howMany = 1) {
      rows.splice(startRow - 1, howMany);
      return this;
    },
    deleteRow(rowNumber) {
      rows.splice(rowNumber - 1, 1);
      return this;
    },
    setColumnWidth(column, width) { columnWidthCalls.push({ column, width }); },
    setFrozenRows(count) { frozenRows = count; }
  };
}

module.exports = { cloneCell, createSheet };
