/**
 * E4 – Input Validation Helpers
 */

const WORKING_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

function parsePositiveInt(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1) return null;
  return num;
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidEmail(value) {
  if (!isNonEmptyString(value)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function isWorkingDay(day) {
  return WORKING_DAYS.includes(day);
}

function mapMysqlError(err, entityName = 'Record', itemLabel = '') {
  if (!err || !err.code) return null;

  if (err.code === 'ER_DUP_ENTRY') {
    const labelPart = itemLabel ? ` '${itemLabel}'` : '';
    return {
      statusCode: 409,
      code: 'DUPLICATE_ENTRY',
      message: `${entityName}${labelPart} already exists`
    };
  }

  if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_ROW_IS_REFERENCED') {
    const labelPart = itemLabel ? ` '${itemLabel}'` : '';
    return {
      statusCode: 409,
      code: 'RECORD_IN_USE',
      message: `Cannot delete ${entityName.toLowerCase()}${labelPart} because it is currently in use`
    };
  }

  if (err.code === 'ER_NO_REFERENCED_ROW_2' || err.code === 'ER_NO_REFERENCED_ROW') {
    return {
      statusCode: 400,
      code: 'INVALID_REFERENCE',
      message: `Referenced record for ${entityName.toLowerCase()} does not exist`
    };
  }

  return null;
}

module.exports = {
  WORKING_DAYS,
  parsePositiveInt,
  isNonEmptyString,
  isValidEmail,
  isValidIsoDate,
  isWorkingDay,
  mapMysqlError
};
