// One-use, memory-only handoff: no chat or student information is persisted.
let pending = null;
function saveDraft(type, draft) { pending = { type, draft: draft || {}, createdAt: Date.now() }; }
function takeDraft(type) {
  if (!pending || pending.type !== type || Date.now() - pending.createdAt > 10 * 60 * 1000) return null;
  const draft = pending.draft;
  pending = null;
  return draft;
}
module.exports = { saveDraft, takeDraft };
