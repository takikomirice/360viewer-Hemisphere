// Shared between the Sheets UI and the browser. Values are never parsed as templates.
function formatI18nMessage_(message, params) {
  if (!message) return '';
  const values = params || {};
  const text = typeof message === 'string' ? message : message[values.count === 1 ? 'one' : 'other'];
  return text.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, function (token, name) {
    return Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : token;
  });
}
