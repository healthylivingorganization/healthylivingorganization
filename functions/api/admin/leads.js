// GET /api/admin/leads — lead source tracking (#35), admin only.
import { ok, dbOrFail, requireAdmin, ensureLeadsTable } from "../_lib.js";
export async function onRequestGet(context){
  const dbMissing=dbOrFail(context); if(dbMissing) return dbMissing;
  const db=context.env.DB;
  const {error}=await requireAdmin(context.request,db); if(error) return error;
  await ensureLeadsTable(db);
  const leads=await db.prepare("SELECT id,lead_type,name,email,detail,source,medium,campaign,ref,referrer_domain,landing_page,form_page,created_at FROM lead_sources ORDER BY created_at DESC,id DESC LIMIT 500").all();
  const counts=await db.prepare("SELECT COALESCE(source,'direct') AS source, COUNT(*) AS n FROM lead_sources GROUP BY COALESCE(source,'direct') ORDER BY n DESC").all();
  return ok({leads:leads.results||[], counts:counts.results||[]});
}
