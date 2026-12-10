/** Repository: branches, users, centres, borrowers. `q` is the db or a transaction handle. */

export const findUserByLogin = (q, loginId) => q.maybe('SELECT * FROM users WHERE login_id = $1 AND active', [loginId]);
export const getUser = (q, id) => q.maybe('SELECT id, ref, branch_id, role, login_id, full_name_bn, full_name_en FROM users WHERE id = $1', [id]);
export const usersOfBranch = (q, branchId) =>
  q.many('SELECT id, ref, branch_id, role, login_id, full_name_bn, full_name_en FROM users WHERE branch_id = $1 ORDER BY role, login_id', [branchId]);
export const getBranch = (q, id) => q.maybe('SELECT * FROM branches WHERE id = $1', [id]);
export const listBranches = (q) => q.many('SELECT * FROM branches ORDER BY ref');

export const centresOfBranch = (q, branchId) => q.many('SELECT * FROM centres WHERE branch_id = $1 ORDER BY code', [branchId]);
export const centresOfOfficer = (q, officerId) => q.many('SELECT * FROM centres WHERE assigned_officer_id = $1 ORDER BY code', [officerId]);
export const getCentre = (q, id) => q.maybe('SELECT * FROM centres WHERE id = $1', [id]);

export const borrowersOfCentres = (q, centreIds) =>
  q.many('SELECT * FROM borrowers WHERE centre_id = ANY($1::uuid[]) ORDER BY centre_id, member_no', [centreIds]);
export const getBorrower = (q, id) => q.maybe('SELECT * FROM borrowers WHERE id = $1', [id]);
export const borrowerByToken = (q, token) => q.maybe('SELECT * FROM borrowers WHERE passbook_token = $1', [token]);
export const borrowerByCode = (q, code) => q.maybe('SELECT * FROM borrowers WHERE passbook_code = $1', [code]);
export const borrowerBranch = (q, borrowerId) =>
  q.maybe('SELECT c.branch_id, c.id AS centre_id FROM borrowers b JOIN centres c ON c.id = b.centre_id WHERE b.id = $1', [borrowerId]);
