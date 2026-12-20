const CAMPUSES = ['南岸校区', '兰花湖片区', '茶园校区'];
function searchOptions(event = {}) {
  const finiteInt = (v, fallback, max) => Number.isInteger(Number(v)) && Number(v) >= 0 ? Math.min(Number(v), max) : fallback;
  return {
    keyword: typeof event.keyword === 'string' ? event.keyword.trim().slice(0, 80) : '',
    category: ['textbook', 'exam', 'literature', 'other'].includes(event.category) ? event.category : '',
    department: typeof event.department === 'string' ? event.department.slice(0, 60) : '',
    condition: ['S', 'A', 'B', 'C'].includes(event.condition) ? event.condition : '',
    campus: CAMPUSES.includes(event.campus) ? event.campus : '',
    maxPrice: Number.isFinite(Number(event.maxPrice)) && Number(event.maxPrice) > 0 ? Math.min(Number(event.maxPrice), 10000) : null,
    pickupOnly: event.pickupOnly === true,
    sort: event.sort === 'price' ? 'price' : 'latest',
    page: finiteInt(event.page, 0, 1000),
    pageSize: Math.max(1, finiteInt(event.pageSize, 10, 30)),
  };
}
function matchesWanted(wanted, book) {
  if (wanted.campus && wanted.campus !== book.campus) return false;
  if (wanted.isbn && wanted.isbn !== book.isbn) return false;
  if (wanted.edition && wanted.edition !== book.edition) return false;
  const title = typeof book.title === 'string' ? book.title.trim() : '';
  let hit = wanted.isbn ? wanted.isbn === book.isbn : !!(title && wanted.title && (title.includes(wanted.title) || wanted.title.includes(title.replace(/[（(].*$/, ''))));
  if (!hit && wanted.course) hit = (book.courses || []).some(c => typeof c.courseName === 'string' && c.courseName.includes(wanted.course));
  if (wanted.expectPrice && Number(book.price) > Number(wanted.expectPrice)) hit = false;
  if (wanted.condition && (!['S','A','B','C'].includes(book.condition) || 'SABC'.indexOf(book.condition) > 'SABC'.indexOf(wanted.condition))) hit = false;
  return hit;
}
module.exports = { searchOptions, matchesWanted };
