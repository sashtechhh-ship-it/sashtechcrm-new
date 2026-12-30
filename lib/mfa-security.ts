// Call only after Supabase getUser(token) has validated this token.
export function hasVerifiedMfa(token:string):boolean {
 try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).aal === 'aal2'; }
 catch { return false; }
}
