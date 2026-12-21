import type { MeResponse } from '@/api/types';
import { Avatar } from '@/components/ui/avatar';

/**
 * The face at the top of your own profile: what people who look you up see (versions/version4.md part 3).
 * Single: your photo (or initial). Locked: your partner's photo with a 🔒, or their initial with a ❤️.
 */
export function ProfileFace({ me, size = 96 }: { me: MeResponse; size?: number }) {
  const partner = me.lock?.partner;
  if (partner) {
    return partner.photo_url ? (
      <Avatar name={partner.first_name} photoUrl={partner.photo_url} photoLabel={`${partner.first_name}'s photo`} badge="🔒" size={size} />
    ) : (
      <Avatar name={partner.first_name} badge="❤️" size={size} />
    );
  }
  return <Avatar name={me.first_name} photoUrl={me.photo_url} photoLabel="Your photo" size={size} />;
}
