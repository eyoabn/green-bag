// Only used by the isolated browser site: authentication itself uses the actual Supabase SDK.
export const pool = { async query(sql) {
  if(sql.includes('check_rate_limit')) return {rows:[{result:{allowed:true}}]};
  if(sql.includes('INSERT INTO public.audit_log')) return {rows:[]};
  throw Error('Unexpected database query in the auth browser fixture');
} };
