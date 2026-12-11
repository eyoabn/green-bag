import type { SupabaseClient, User } from "@supabase/supabase-js";

/** Authentication is not complete until the authoritative, active profile is available. */
export async function activeProfile(client: SupabaseClient, user: User) {
  const {data:p,error} = await client.from("profiles").select("id,full_name,phone,role,is_active,avatar_url").eq("id",user.id).maybeSingle();
  if (error || !p || !["customer","teacher","admin"].includes(p.role) || p.is_active !== true) {
    await client.auth.signOut({scope:"local"});
    const inactive = !!p && p.is_active === false;
    return { ok:false as const, status:inactive ? 403 : 503, error:inactive ? "This account is inactive. Contact the factory desk." : "We could not load your account profile. Please try signing in again." };
  }
  return {ok:true as const,user:{id:user.id,email:user.email,full_name:p.full_name || "Customer",phone:p.phone || "",role:p.role,is_active:true,avatar_url:p.avatar_url || ""}};
}
