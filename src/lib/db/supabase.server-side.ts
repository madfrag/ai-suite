import 'server-only';
import { getAdminSupabaseClient } from '@/lib/supabase/admin';

// Supabase now holds only the rate-limit counters; visitors' content lives in
// their browser (src/lib/local-db).
export const supabaseDb = {
  async incrementRateLimit({
    ipAddress,
    endpoint,
    signal,
  }: {
    ipAddress: string;
    endpoint: string;
    signal: AbortSignal;
  }) {
    // Uses the service-role client deliberately: this table isn't scoped to a
    // user, and the RPC's EXECUTE grant is now restricted to service_role only
    // (see the 20260909000000 migration) so a caller with just the publishable
    // key can't invoke it with an arbitrary IP.
    const supabase = getAdminSupabaseClient();
    return await supabase
      .rpc('increment_rate_limit', {
        p_ip_address: ipAddress,
        p_endpoint: endpoint,
      })
      .abortSignal(signal);
  },
};
