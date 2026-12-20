// utils/student-id.js - 重庆工商大学（CTBU）学号规则
// 学号共 10 位：入学年份(4) + 学院代码(2) + 班级(2) + 班内序号(2)
// 示例：2021401900 → 2021 级 / 学院代码 40 / 19 班 / 序号 00
const ID_LENGTH = 10;
const MIN_YEAR = 2000;

function currentYear() {
  return new Date().getFullYear();
}

function parse(sid) {
  const s = String(sid || '').trim();
  if (!/^\d{10}$/.test(s)) return null;
  return {
    entranceYear: Number(s.slice(0, 4)),
    collegeCode: s.slice(4, 6),
    classNo: Number(s.slice(6, 8)),
    seqNo: Number(s.slice(8, 10)),
  };
}

// 完整校验：位数、入学年份范围、班内序号
function check(sid) {
  const s = String(sid || '').trim();
  if (!/^\d+$/.test(s)) return { valid: false, message: '学号只能为数字' };
  if (s.length !== ID_LENGTH) return { valid: false, message: `CTBU 学号为 ${ID_LENGTH} 位数字` };
  const p = parse(s);
  const y = currentYear();
  if (p.entranceYear < MIN_YEAR || p.entranceYear > y) {
    return { valid: false, message: `学号中的入学年份需在 ${MIN_YEAR}-${y} 之间` };
  }
  if (p.seqNo === 0) return { valid: false, message: '学号末两位（班内序号）有误' };
  return { valid: true, ...p };
}

// 从班级文本提取班号：支持「会计2103班」「会计学3班」「3班」「03」
function extractClassNo(text) {
  const nums = String(text || '').match(/\d+/g);
  if (!nums || !nums.length) return null;
  let n = nums[nums.length - 1];
  if (n.length > 2) n = n.slice(-2);
  const v = Number(n);
  return Number.isNaN(v) ? null : v;
}

// 班级文本与学号中的班级位是否一致
function classMatches(text, sid) {
  const p = parse(sid);
  if (!p) return false;
  const n = extractClassNo(text);
  return n !== null && n === p.classNo;
}

module.exports = {
  ID_LENGTH, MIN_YEAR, parse, check, extractClassNo, classMatches, currentYear,
};
